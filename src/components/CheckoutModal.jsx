import { useState } from 'react';
import { useApp } from '../state/store';
import { paymentsApi } from '../lib/api';
import { IconShield, IconCreditCard, IconLock, IconCheck } from './Icons';

export default function CheckoutModal({ isOpen, onClose, plan = 'pro', billing = 'monthly', onSuccess }) {
  const { dispatch, toast } = useApp();
  const [step, setStep] = useState('form'); // 'form' | 'processing' | 'success'
  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [cardName, setCardName] = useState('Hetvi Thakkar');
  const [expiry, setExpiry] = useState('12/28');
  const [cvv, setCvv] = useState('888');
  const [error, setError] = useState(null);

  if (!isOpen) return null;

  const isYearly = billing === 'yearly';
  const priceDisplay = plan === 'pro'
    ? (isYearly ? '₹639 / month (billed ₹7,668/yr)' : '₹799 / month')
    : '₹10,000 / year';

  const amountCharged = plan === 'pro'
    ? (isYearly ? '₹7,668' : '₹799')
    : '₹10,000';

  const handleCardNumberChange = (e) => {
    let val = e.target.value.replace(/\D/g, '').slice(0, 16);
    let formatted = val.match(/.{1,4}/g)?.join(' ') || val;
    setCardNumber(formatted);
  };

  const handleExpiryChange = (e) => {
    let val = e.target.value.replace(/\D/g, '').slice(0, 4);
    if (val.length >= 3) {
      val = val.slice(0, 2) + '/' + val.slice(2);
    }
    setExpiry(val);
  };

  const handleCvvChange = (e) => {
    let val = e.target.value.replace(/\D/g, '').slice(0, 4);
    setCvv(val);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (cardNumber.replace(/\s/g, '').length < 15) {
      setError('Please enter a valid 16-digit card number.');
      return;
    }
    if (!cardName.trim()) {
      setError('Please enter the cardholder name.');
      return;
    }
    if (expiry.length < 5) {
      setError('Please enter a valid expiry date (MM/YY).');
      return;
    }
    if (cvv.length < 3) {
      setError('Please enter a valid CVV.');
      return;
    }

    setStep('processing');

    try {
      // Simulate real-world payment authorization delay
      await new Promise((resolve) => setTimeout(resolve, 2200));

      const res = await paymentsApi.activate({ plan, billing });
      
      dispatch({
        type: 'SET_PLAN',
        plan: res.plan,
        planExpiresAt: res.planExpiresAt,
      });

      toast(`🎉 Upgraded to ${plan.toUpperCase()} plan successfully!`, 'ok');
      setStep('success');
      if (onSuccess) onSuccess(res);
    } catch (err) {
      setError(err.message || 'Payment simulation failed. Please try again.');
      setStep('form');
    }
  };

  const handleFinish = () => {
    setStep('form');
    onClose();
  };

  return (
    <div className="checkout-overlay" onClick={step === 'processing' ? null : onClose}>
      <div className="checkout-modal" onClick={(e) => e.stopPropagation()}>
        <div className="checkout-header">
          <div className="checkout-title-wrap">
            <IconShield />
            <div className="checkout-title">
              {step === 'success' ? 'Payment Confirmed' : 'Secure Checkout'}
            </div>
          </div>
          {step !== 'processing' && (
            <button className="checkout-close-btn" onClick={onClose} aria-label="Close">
              &times;
            </button>
          )}
        </div>

        <div className="checkout-body">
          {step === 'form' && (
            <>
              <div className="checkout-summary-box">
                <div>
                  <div className="checkout-summary-plan">
                    Datanova {plan.toUpperCase()} Plan
                  </div>
                  <div className="checkout-summary-sub">
                    {billing === 'yearly' ? 'Annual Billing (Save 20%)' : 'Monthly Billing'}
                  </div>
                </div>
                <div className="checkout-summary-price">
                  <div className="checkout-summary-amount">{amountCharged}</div>
                  <div className="checkout-summary-period">{priceDisplay}</div>
                </div>
              </div>

              {error && (
                <div style={{ color: 'var(--rose)', fontSize: 12.5, marginBottom: 12, fontWeight: 600 }}>
                  {error}
                </div>
              )}

              <form className="checkout-form" onSubmit={handleSubmit}>
                <div className="checkout-field">
                  <label>
                    <span>Card Number</span>
                    <span style={{ color: 'var(--text-faint)', fontSize: 11 }}>Demo Card Pre-filled</span>
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      className="checkout-input"
                      style={{ paddingLeft: 38 }}
                      value={cardNumber}
                      onChange={handleCardNumberChange}
                      placeholder="4242 4242 4242 4242"
                      required
                    />
                    <div style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', display: 'flex', color: 'var(--text-faint)' }}>
                      <IconCreditCard style={{ width: 16, height: 16 }} />
                    </div>
                  </div>
                </div>

                <div className="checkout-field">
                  <label>Cardholder Name</label>
                  <input
                    type="text"
                    className="checkout-input"
                    value={cardName}
                    onChange={(e) => setCardName(e.target.value)}
                    placeholder="Full name on card"
                    required
                  />
                </div>

                <div className="checkout-field-row">
                  <div className="checkout-field">
                    <label>Expires</label>
                    <input
                      type="text"
                      className="checkout-input"
                      value={expiry}
                      onChange={handleExpiryChange}
                      placeholder="MM/YY"
                      required
                    />
                  </div>
                  <div className="checkout-field">
                    <label>CVV / CVC</label>
                    <input
                      type="password"
                      className="checkout-input"
                      value={cvv}
                      onChange={handleCvvChange}
                      placeholder="123"
                      maxLength={4}
                      required
                    />
                  </div>
                </div>

                <button type="submit" className="btn btn-primary card-cta-btn" style={{ marginTop: 8 }}>
                  <IconLock style={{ width: 15, height: 15, marginRight: 4 }} />
                  Pay {amountCharged} &amp; Activate Plan
                </button>
              </form>

              <div className="checkout-trust-badge">
                <IconShield /> 256-bit encrypted simulation &bull; Zero real charges
              </div>
            </>
          )}

          {step === 'processing' && (
            <div className="checkout-processing">
              <div className="spinner-ring" />
              <h4>Authorising Payment...</h4>
              <p>Communicating with banking gateway and provisioning your subscription access.</p>
            </div>
          )}

          {step === 'success' && (
            <div className="checkout-success">
              <div className="checkout-success-icon">
                <IconCheck />
              </div>
              <h4>Payment Successful!</h4>
              <p>
                Your account has been upgraded to <strong>Datanova {plan.toUpperCase()}</strong>.
                All 10 machine learning models, 500,000 row datasets, and full PDF downloads are now unlocked.
              </p>
              <button className="btn btn-primary" style={{ width: '100%' }} onClick={handleFinish}>
                Continue to Datanova
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
