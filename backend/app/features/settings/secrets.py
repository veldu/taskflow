from typing import Optional

from app.features.settings.schemas import AICloudProvider

KEYRING_SERVICE_NAME = "TaskFlow"


def _get_keyring_module():
    try:
        import keyring  # type: ignore
    except ImportError as exc:
        raise RuntimeError(
            "Python package 'keyring' is required to store cloud API keys securely."
        ) from exc
    return keyring


def _get_secret_name(provider: AICloudProvider) -> str:
    return "cloud-api-key:{provider}".format(provider=provider.value)


class AISecretService:
    def has_api_key(self, provider: AICloudProvider) -> bool:
        return bool(self.get_api_key(provider))

    def get_api_key(self, provider: AICloudProvider) -> Optional[str]:
        keyring = _get_keyring_module()
        return keyring.get_password(KEYRING_SERVICE_NAME, _get_secret_name(provider))

    def save_api_key(self, provider: AICloudProvider, api_key: str) -> None:
        keyring = _get_keyring_module()
        keyring.set_password(KEYRING_SERVICE_NAME, _get_secret_name(provider), api_key.strip())

    def delete_api_key(self, provider: AICloudProvider) -> None:
        keyring = _get_keyring_module()
        try:
            keyring.delete_password(KEYRING_SERVICE_NAME, _get_secret_name(provider))
        except Exception:
            return


ai_secret_service = AISecretService()
