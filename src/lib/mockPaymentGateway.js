export class MockPaymentGateway {
  #charges = [];
  #refunds = [];

  async charge({ token, amountCents, reference }) {
    if (token === 'tok_declined') {
      return { ok: false, reason: 'card_declined' };
    }
    if (token !== 'tok_success') {
      return { ok: false, reason: 'invalid_token' };
    }
    this.#charges.push({ amountCents, reference });
    return { ok: true, chargeId: `ch_${this.#charges.length}` };
  }

  async refund({ amountCents, reference }) {
    this.#refunds.push({ amountCents, reference });
    return { ok: true, refundId: `rf_${this.#refunds.length}` };
  }

  get refunds() {
    return [...this.#refunds];
  }

  // Tests use this to prove a card was charged only once.
  get chargeCount() {
    return this.#charges.length;
  }
}
