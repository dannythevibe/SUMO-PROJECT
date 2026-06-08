import asyncio
from pathlib import Path

import traci
from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import RedirectResponse

from tlcs.agent import Agent
from tlcs.constants import DEFAULT_MODEL_PATH, DEFAULT_SETTINGS_PATH, TESTING_SETTINGS_FILE, TRAINING_SETTINGS_FILE, GREEN_PHASES, ACTION_SWITCH, ACTION_KEEP
from tlcs.env import Environment
from tlcs.settings import load_testing_settings, load_training_settings

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount the vanilla dashboard
app.mount("/dashboard", StaticFiles(directory=Path(__file__).parent.parent.parent / "vanilla_dashboard", html=True), name="dashboard")

@app.get("/")
def redirect_to_dashboard():
    return RedirectResponse(url="/dashboard")

@app.websocket("/ws/simulation")
async def simulation_endpoint(websocket: WebSocket):
    await websocket.accept()

    await websocket.send_json({"status": "loading", "message": "Initializing AI Agent..."})
    await asyncio.sleep(1.5)

    settings_file = DEFAULT_SETTINGS_PATH / TESTING_SETTINGS_FILE
    settings = load_testing_settings(settings_file)
    model_path = DEFAULT_MODEL_PATH

    training_settings_path = model_path / TRAINING_SETTINGS_FILE
    if not training_settings_path.exists():
        training_settings_path = DEFAULT_SETTINGS_PATH / TRAINING_SETTINGS_FILE

    agent = Agent(
        settings=load_training_settings(training_settings_path),
        epsilon=0,
        model_path=model_path,
    )

    await websocket.send_json({"status": "loading", "message": "Preparing SUMO Environment..."})
    await asyncio.sleep(1.5)

    env = Environment(
        n_cars_generated=settings.n_cars_generated,
        max_steps=settings.max_steps,
        yellow_duration=settings.yellow_duration,
        green_duration=settings.green_duration,
        turn_chance=settings.turn_chance,
        gui=False, # Disable GUI so it doesn't pop up over the dashboard
        sumocfg_file=settings.sumocfg_file,
    )

    env.generate_routefile(seed=settings.episode_seed)
    
    await websocket.send_json({"status": "starting", "message": "Starting Simulation..."})
    await asyncio.sleep(0.5)
    
    try:
        env.activate()
        
        while not env.is_over():
            state = env.get_state()
            action = agent.choose_action(state)

            for stats in env.execute_yield(action):
                current_traci_phase = env.conn.trafficlight.getPhase("TL")
                is_yellow = current_traci_phase in [1, 3, 5, 7] # Yellow phases
                
                data = {
                    "queueNS": int(env.conn.edge.getLastStepHaltingNumber("N2TL") + env.conn.edge.getLastStepHaltingNumber("S2TL")),
                    "queueEW": int(env.conn.edge.getLastStepHaltingNumber("E2TL") + env.conn.edge.getLastStepHaltingNumber("W2TL")),
                    "phase": "NS" if env.current_phase_index == 0 else "EW",
                    "phaseColor": "yellow" if is_yellow else "green",
                    "timeInPhase": env.phase_duration,
                    "totalPassed": stats.arrived_vehicles,
                    "cumWait": stats.waiting_time
                }
                await websocket.send_json(data)
                await asyncio.sleep(0.1)

        await websocket.send_json({"status": "completed"})
    except Exception as e:
        print(f"WebSocket error: {e}")
    finally:
        env.deactivate()
        await websocket.close()
