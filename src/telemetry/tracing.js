const span = {
  setAttribute() {},
  recordException() {},
  setStatus() {},
  end() {},
}

export function withSpan(_name, _attributes, callback) {
  return callback(span)
}
