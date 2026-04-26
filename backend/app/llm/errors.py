class CloudModeNotReadyError(RuntimeError):
    def __init__(self, reason: str, message: str = ""):
        self.reason = reason
        default_message = "Cloud mode requires a valid API key and model configuration."
        super().__init__(message or default_message)


class CloudProviderRequestError(RuntimeError):
    def __init__(self, message: str):
        super().__init__(message)
