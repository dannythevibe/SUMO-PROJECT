from numpy.typing import NDArray
from tlcs.constants import ACTION_KEEP, ACTION_SWITCH

class FixedTimeAgent:
    def __init__(self, switch_interval: int):
        """
        Args:
            switch_interval: Number of steps (decision points) to wait before switching.
        """
        self.switch_interval = switch_interval
        self.steps_since_switch = 0

    def choose_action(self, state: NDArray) -> int:
        if self.steps_since_switch >= self.switch_interval:
            self.steps_since_switch = 0
            return ACTION_SWITCH
        else:
            self.steps_since_switch += 1
            return ACTION_KEEP
