"""Compatibility entrypoint for the consolidated capture regression suite.

The canonical suite executes the current repository SQL against the
complete capture schema, including migration 0011.
"""

import runpy
from pathlib import Path

runpy.run_path(
    str(
        Path(__file__).with_name(
            "smart-capture-fence-regression.py"
        )
    ),
    run_name="__main__",
)
