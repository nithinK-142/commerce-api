export const orderStatuses = ['pending', 'confirmed', 'processing', 'packed', 'shipped', 'delivered', 'cancelled', 'refunded']

export const transitions = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: ['refunded'],
  cancelled: [],
  refunded: [],
}

export const paymentStatuses = ['pending', 'authorized', 'paid', 'failed', 'partially_refunded', 'refunded']

export const paymentMethods = ['card', 'upi', 'netbanking', 'wallet', 'cod']

export const carriers = ['Blue Dart', 'Delhivery', 'DTDC', 'Ecom Express', 'Xpressbees', 'India Post']

