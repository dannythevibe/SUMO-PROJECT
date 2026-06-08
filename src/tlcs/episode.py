from dataclasses import dataclass

from numpy.typing import NDArray

from tlcs.agent import Agent
from tlcs.env import Environment, EnvStats


@dataclass
class Record:
    """Single time-step transition experienced during an episode.

    Attributes:
        state: Environment state observed before taking the action.
        action: Action chosen by the agent.
        reward: Reward obtained after executing the action.
    """

    state: NDArray
    action: int
    reward: float
    done: bool


def run_episode(env: Environment, agent: Agent, seed: int) -> tuple[list[Record], list[EnvStats]]:
    """Runs one episode and returns per-step records and environment statistics.

    Args:
        env: Environment to interact with.
        agent: Agent used to select actions from states.
        seed: Seed used to generate the route file for this episode.

    Returns:
        A tuple (history, env_stats) where:
            history is the list of per-step records.
            env_stats is the list of environment statistics for each executed action.
    """
    env.generate_routefile(seed=seed)

    previous_total_wait = 0.0
    history: list[Record] = []
    env_stats: list[EnvStats] = []

    env.activate()

    while not env.is_over():
        state = env.get_state()
        action = agent.choose_action(state)

        action_stats = env.execute(action)
        env_stats.extend(action_stats)

        total_queue = env.get_queue_length()
        total_delay = env.get_cumulated_waiting_time()
        
        # Marginal delay accumulated in the current step interval
        marginal_delay = total_delay - previous_total_wait
        
        # Reward penalizes current queue length and new delay
        reward = -(total_queue + marginal_delay)
        
        previous_total_wait = total_delay

        record = Record(state=state, action=action, reward=reward, done=env.is_over())
        history.append(record)

    env.deactivate()

    return history, env_stats
