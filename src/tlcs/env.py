from dataclasses import dataclass
from pathlib import Path
import uuid
import numpy as np
import traci
from numpy.typing import NDArray
from sumolib import checkBinary

from tlcs.constants import (
    CELLS_PER_LANE_GROUP,
    INCOMING_EDGES,
    LANE_DISTANCE_TO_CELL,
    LANE_ID_TO_GROUP,
    ROAD_MAX_LENGTH,
    STATE_SIZE,
    TL_GREEN_TO_YELLOW,
    TRAFFIC_LIGHT_ID,
)
from tlcs.generator import generate_routefile


@dataclass
class EnvStats:
    """Snapshot of environment statistics for a single simulation step."""

    queue_length: int
    arrived_vehicles: int
    waiting_time: float


class Environment:
    """Reinforcement-learning environment wrapper around a SUMO traffic simulation."""

    def __init__(  # noqa: PLR0913
        self,
        n_cars_generated: int,
        max_steps: int,
        yellow_duration: int,
        green_duration: int,
        turn_chance: float,
        sumocfg_file: Path,
        gui: bool,
    ) -> None:
        """Initialize the environment."""
        self.n_cars_generated = n_cars_generated
        self.max_steps = max_steps
        self.yellow_duration = yellow_duration
        self.green_duration = green_duration
        self.turn_chance = turn_chance
        self.sumocfg_file = sumocfg_file
        self.gui = gui

        self.step = 0
        self.current_phase_index = 0
        self.phase_duration = 0
        self.label = str(uuid.uuid4())
        self.conn = None
        self.route_file = Path("intersection") / f"episode_routes_{self.label}.rou.xml"

    def build_sumo_cmd(self) -> list[str]:
        sumo_binary = checkBinary("sumo-gui" if self.gui else "sumo")

        if not self.sumocfg_file.exists():
            msg = f"SUMO config not found at '{self.sumocfg_file}'"
            raise FileNotFoundError(msg)

        return [
            sumo_binary,
            "-c",
            str(self.sumocfg_file),
            "--route-files",
            str(self.route_file),
            "--no-step-log",
            "true",
            "--waiting-time-memory",
            str(self.max_steps),
        ]

    def activate(self) -> None:
        """Start the SUMO simulation."""
        sumo_cmd = self.build_sumo_cmd()
        traci.start(sumo_cmd, label=self.label)
        self.conn = traci.getConnection(self.label)

    def deactivate(self) -> None:
        """Stop the SUMO simulation."""
        if self.conn:
            self.conn.close()
        if hasattr(self, 'route_file') and self.route_file.exists():
            try:
                self.route_file.unlink()
            except OSError:
                pass

    def is_over(self) -> bool:
        return self.step >= self.max_steps

    def generate_routefile(self, seed: int) -> None:
        generate_routefile(
            out_file=self.route_file,
            seed=seed,
            n_cars_generated=self.n_cars_generated,
            max_steps=self.max_steps,
            turn_chance=self.turn_chance,
        )

    def _get_lane_cell(self, lane_pos: float) -> int:
        lane_pos = ROAD_MAX_LENGTH - lane_pos
        lane_pos = max(0.0, min(ROAD_MAX_LENGTH, lane_pos))

        for distance, cell in LANE_DISTANCE_TO_CELL.items():
            if lane_pos <= distance:
                return cell

        msg = "Error while getting lane cell."
        raise RuntimeError(msg)

    def get_state(self) -> NDArray:
        state = np.zeros(86, dtype=float)
        
        for car_id in self.conn.vehicle.getIDList():
            lane_id = self.conn.vehicle.getLaneID(car_id)
            if lane_id in LANE_ID_TO_GROUP:
                lane_group = LANE_ID_TO_GROUP[lane_id]
                lane_pos = self.conn.vehicle.getLanePosition(car_id)
                cell = self._get_lane_cell(lane_pos)
                state[lane_group * CELLS_PER_LANE_GROUP + cell] = 1.0

        state[80] = self.conn.edge.getLastStepHaltingNumber("N2TL")
        state[81] = self.conn.edge.getLastStepHaltingNumber("S2TL")
        state[82] = self.conn.edge.getLastStepHaltingNumber("E2TL")
        state[83] = self.conn.edge.getLastStepHaltingNumber("W2TL")

        state[84] = float(self.current_phase_index)
        state[85] = float(self.phase_duration)

        return state

    def get_cumulated_waiting_time(self) -> float:
        waiting_times = 0.0
        for edge_id in INCOMING_EDGES:
            waiting_times += self.conn.edge.getWaitingTime(edge_id)
        return waiting_times

    def _set_yellow_phase(self, green_phase_code: int) -> None:
        yellow_phase_code = TL_GREEN_TO_YELLOW[green_phase_code]
        self.conn.trafficlight.setPhase(TRAFFIC_LIGHT_ID, yellow_phase_code)

    def _set_green_phase(self, green_phase_code: int) -> None:
        self.conn.trafficlight.setPhase(TRAFFIC_LIGHT_ID, green_phase_code)

    def _simulate(self, duration: int) -> list[EnvStats]:
        stats: list[EnvStats] = []
        steps_todo = min(duration, self.max_steps - self.step)

        for _ in range(steps_todo):
            self.conn.simulationStep()
            self.step += 1
            queue_length = self.get_queue_length()
            arrived = self.conn.simulation.getArrivedNumber()
            waiting = self.get_cumulated_waiting_time()
            stats.append(EnvStats(
                queue_length=queue_length,
                arrived_vehicles=arrived,
                waiting_time=waiting
            ))

        return stats

    def execute(self, action: int) -> list[EnvStats]:
        from tlcs.constants import ACTION_KEEP, ACTION_SWITCH, GREEN_PHASES

        stats: list[EnvStats] = []

        if action == ACTION_SWITCH:
            current_green_phase = GREEN_PHASES[self.current_phase_index]
            self._set_yellow_phase(current_green_phase)
            stats_yellow = self._simulate(self.yellow_duration)
            stats.extend(stats_yellow)

            self.phase_duration = 0
            self.current_phase_index = (self.current_phase_index + 1) % len(GREEN_PHASES)

        if self.is_over():
            return stats

        next_green_phase = GREEN_PHASES[self.current_phase_index]
        self._set_green_phase(next_green_phase)
        stats_green = self._simulate(self.green_duration)
        stats.extend(stats_green)

        self.phase_duration += self.green_duration

        return stats

    def execute_yield(self, action: int):
        """Execute an action and yield the state progressively."""
        from tlcs.constants import ACTION_KEEP, ACTION_SWITCH, GREEN_PHASES

        if action == ACTION_SWITCH:
            current_green_phase = GREEN_PHASES[self.current_phase_index]
            self._set_yellow_phase(current_green_phase)
            
            steps_todo = min(self.yellow_duration, self.max_steps - self.step)
            for _ in range(steps_todo):
                self.conn.simulationStep()
                self.step += 1
                yield EnvStats(
                    queue_length=self.get_queue_length(),
                    arrived_vehicles=self.conn.simulation.getArrivedNumber(),
                    waiting_time=self.get_cumulated_waiting_time()
                )

            self.phase_duration = 0
            self.current_phase_index = (self.current_phase_index + 1) % len(GREEN_PHASES)

        if self.is_over():
            return

        next_green_phase = GREEN_PHASES[self.current_phase_index]
        self._set_green_phase(next_green_phase)
        
        steps_todo = min(self.green_duration, self.max_steps - self.step)
        for _ in range(steps_todo):
            self.conn.simulationStep()
            self.step += 1
            self.phase_duration += 1
            yield EnvStats(
                queue_length=self.get_queue_length(),
                arrived_vehicles=self.conn.simulation.getArrivedNumber(),
                waiting_time=self.get_cumulated_waiting_time()
            )

    def get_queue_length(self) -> int:
        halt_n = self.conn.edge.getLastStepHaltingNumber("N2TL")
        halt_s = self.conn.edge.getLastStepHaltingNumber("S2TL")
        halt_e = self.conn.edge.getLastStepHaltingNumber("E2TL")
        halt_w = self.conn.edge.getLastStepHaltingNumber("W2TL")
        return int(halt_n + halt_s + halt_e + halt_w)
