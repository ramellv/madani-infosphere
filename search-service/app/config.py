import os
from pathlib import Path
from dotenv import load_dotenv

# Base paths
APP_DIR = Path(__file__).resolve().parent
SERVICE_DIR = APP_DIR.parent
ROOT_DIR = SERVICE_DIR.parent

# Load environment variables
env_target = os.getenv("ENVIRONMENT", "").lower()
if env_target == "test" or os.getenv("DB_NAME") in ("madani_infosphere_test", "madani_infosphere_revision1_test", "madani_infosphere_revision2_test"):
    test_env_path = SERVICE_DIR / ".env.test"
    if test_env_path.exists():
        load_dotenv(dotenv_path=test_env_path, override=True)
    else:
        load_dotenv(dotenv_path=SERVICE_DIR / ".env")
else:
    env_path = SERVICE_DIR / ".env"
    if env_path.exists():
        load_dotenv(dotenv_path=env_path)
    else:
        load_dotenv()

# Database credentials
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = int(os.getenv("DB_PORT", 3306))
DB_USER = os.getenv("DB_USER", "root")
DB_PASSWORD = os.getenv("DB_PASSWORD", "")
DB_NAME = os.getenv("DB_NAME", "madani_infosphere")

# Server configuration
PORT = int(os.getenv("PORT", 8000))
ENVIRONMENT = os.getenv("ENVIRONMENT", "development")

def get_upload_dir() -> Path:
    env_upload_dir = os.getenv("UPLOAD_DIR")
    if env_upload_dir:
        upload_path = Path(env_upload_dir)
        if not upload_path.is_absolute():
            return (SERVICE_DIR / upload_path).resolve()
        return upload_path.resolve()
    if os.getenv("ENVIRONMENT") == "test":
        return (ROOT_DIR / "backend" / "uploads_test").resolve()
    return (ROOT_DIR / "backend" / "uploads").resolve()

UPLOAD_DIR = get_upload_dir()

# Document format categories
EXTRACTABLE_EXTENSIONS = {".pdf", ".docx", ".csv"}
NO_TEXT_EXTENSIONS = {".xlsx", ".pptx"}

EXTRACTABLE_MIME_TYPES = {
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "text/csv",
    "application/csv",
    "text/plain",
}

NO_TEXT_MIME_TYPES = {
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
}
