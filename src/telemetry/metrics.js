function instrument() {
  return { add() {}, record() {} }
}

export const requestCounter = instrument()
export const requestDuration = instrument()
export const orderCounter = instrument()
export const checkoutCounter = instrument()
export const inventoryAdjustments = instrument()
