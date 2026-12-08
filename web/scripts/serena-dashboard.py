import os
import time
from pathlib import Path

os.environ["SERENA_USAGE_REPORTING"] = "false"

from serena.agent import SerenaAgent
from serena.config.serena_config import SerenaConfig

directory = Path(os.environ.get("CURSOR_PHONE_STATE") or (Path.home() / ".cursor-phone"))
directory.mkdir(parents=True, exist_ok=True)
url_path = directory / "serena-dashboard.url"
err_path = directory / "serena-dashboard.err"
project = os.environ.get("CURSOR_PHONE_PROJECT") or os.getcwd()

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
