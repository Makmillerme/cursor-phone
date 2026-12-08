import os
import time
from pathlib import Path

os.environ["SERENA_USAGE_REPORTING"] = "false"

from serena.agent import SerenaAgent
from serena.config.serena_config import SerenaConfig

state = (
    os.environ.get("CURSOR_MOBILE_STATE")
    or os.environ.get("CURSOR_PHONE_STATE")
    or ""
)
home_state = Path.home() / ".cursor-mobile"
legacy_state = Path.home() / ".cursor-phone"
directory = Path(state) if state else (home_state if home_state.exists() or not legacy_state.exists() else legacy_state)
directory.mkdir(parents=True, exist_ok=True)
url_path = directory / "serena-dashboard.url"
err_path = directory / "serena-dashboard.err"
project = (os.environ.get("CURSOR_MOBILE_PROJECT") or os.environ.get("CURSOR_PHONE_PROJECT") or "").strip()
if not project:
    err_path.write_text("Немає CURSOR_MOBILE_PROJECT — обери workspace у Cursor Mobile")
    raise SystemExit("Немає CURSOR_MOBILE_PROJECT")

try:
    config = SerenaConfig.from_config_file()
    config.web_dashboard = True
    config.web_dashboard_open_on_launch = False
    config.web_dashboard_interface = "browser"
    agent = SerenaAgent(project=project, serena_config=config)
    manager = agent._dashboard_manager
    if manager is None or not manager.url:
        raise RuntimeError("Дашборд Serena не стартував")
    url_path.write_text(manager.url)
    err_path.unlink(missing_ok=True)
    while True:
        time.sleep(3600)
except Exception as error:
    err_path.write_text(str(error))
    raise
