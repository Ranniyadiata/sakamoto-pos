function httpError(status, message, errorCode) {
  const error = new Error(message);
  error.status = status;
  error.publicMessage = message;
  if (errorCode) error.errorCode = errorCode;
  return error;
}

module.exports = {
  httpError
};
