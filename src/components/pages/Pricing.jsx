import { useState } from 'react';
import { useApp } from '../../state/store';
import CheckoutModal from '../CheckoutModal';
import { IconCheck, IconCrown, IconZap, IconBuilding, IconChevron } from '../Icons';

const FAQS = [
  {
    q: 'Can I switch or upgrade my plan at any time?',
    a: 'Yes! You can upgrade from Free to Pro or Enterprise whenever you need higher dataset row limits, advanced machine learning algorithms, or team certification workflows.',
  },
  {
    q: 'How does the 10,000 row limit on the Free plan work?',
    a: 'On the Free plan, you can upload and clean CSV datasets up to 10,000 rows. If your dataset is larger, you can sample it or upgrade to Pro which handles up to 500,000 rows.',
  },
  {
    q: 'What is the difference between the 5 free and 5 advanced ML algorithms?',
    a: 'Free includes Logistic Regression, Decision Trees (CART), Random Forest, Gaussian Naive Bayes, and K-Nearest Neighbors. Pro and Enterprise unlock ExtraTrees, AdaBoost, Histogram Gradient Boosting, Support Vector Machines (RBF), and Deep Neural Networks (Adam/ReLU).',
  },
  {
    q: 'Is payment processed immediately in this demo environment?',
    a: 'Yes, this environment uses our built-in instant checkout simulator. You can test upgrading with any sample card without any real bank transactions.',
  },
];

export default function Pricing() {
  const { state } = useApp();
  const [billing, setBilling] = useState('monthly'); // 'monthly' | 'yearly'
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState('pro');
  const [openFaq, setOpenFaq] = useState(null);

  const currentPlan = state.plan || 'free';
  const isYearly = billing === 'yearly';

  const openCheckout = (planKey) => {
    setSelectedPlan(planKey);
    setModalOpen(true);
  };

  const toggleFaq = (idx) => {
    setOpenFaq(openFaq === idx ? null : idx);
  };

  return (
    <div className="pricing-page">
      {/* Hero header */}
      <div className="pricing-hero">
        <div className="pricing-hero-badge">
          <IconCrown />
          <span>Flexible Plans for Every Stage</span>
        </div>
        <h1 className="pricing-hero-title">Predictive Intelligence, Scaled for You</h1>
        <p className="pricing-hero-sub">
          Train and deploy machine learning pipelines directly in your browser.
          Choose the capacity, models, and team governance that fit your workflow.
        </p>

        {/* Monthly / Yearly Billing Toggle */}
        <div className="billing-toggle-wrap">
          <div className="billing-pill-container">
            <button
              className={'billing-btn' + (!isYearly ? ' active' : '')}
              onClick={() => setBilling('monthly')}
            >
              Monthly Billing
            </button>
            <button
              className={'billing-btn' + (isYearly ? ' active' : '')}
              onClick={() => setBilling('yearly')}
            >
              Yearly Billing
              <span className="save-badge">Save 20%</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3 Tier Cards */}
      <div className="pricing-grid">
        {/* FREE TIER */}
        <div className={'pricing-card' + (currentPlan === 'free' ? ' current' : '')}>
          <div className="card-top">
            <div>
              <div className="card-tier-name" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <IconZap style={{ width: 20, height: 20, stroke: 'var(--teal)' }} />
                Free
              </div>
              <div className="card-tier-desc">For students, researchers, and beginners.</div>
            </div>
          </div>

          <div className="card-price-wrap">
            <span className="card-price-num">₹0</span>
            <span className="card-price-unit">/ month</span>
          </div>

          <ul className="card-features">
            <li className="card-feature-item">
              <IconCheck /> <span><strong>5 of the 10</strong> ML algorithms</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Maximum <strong>10,000 rows</strong> per dataset</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Automatic model recommendations</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Train and compare selected models</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Basic AI insights and explainability</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>PDF reports with limited exports</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Personal workspace</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Model Recommendation</span>
            </li>
          </ul>

          <div style={{ marginTop: 'auto' }}>
            {currentPlan === 'free' ? (
              <div className="current-pill-tag">
                <IconCheck /> Your Current Plan
              </div>
            ) : (
              <button className="btn btn-secondary card-cta-btn" disabled>
                Basic Tier Included
              </button>
            )}
          </div>
        </div>

        {/* PRO TIER */}
        <div className={'pricing-card featured' + (currentPlan === 'pro' ? ' current' : '')}>
          <div className="popular-ribbon">
            <IconCrown /> Most Popular
          </div>

          <div className="card-top">
            <div>
              <div className="card-tier-name" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <IconCrown style={{ width: 20, height: 20, stroke: 'var(--teal)' }} />
                Pro
              </div>
              <div className="card-tier-desc">For analysts and data professionals.</div>
            </div>
          </div>

          <div className="card-price-wrap">
            {isYearly && <span className="card-price-strike">₹799</span>}
            <span className="card-price-num">{isYearly ? '₹639' : '₹799'}</span>
            <span className="card-price-unit">/ user / month</span>
          </div>

          <ul className="card-features">
            <li className="card-feature-item">
              <IconCheck /> <span><strong>All 10</strong> ML algorithms unlocked</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span><strong>100 analyses</strong> per month</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Maximum <strong>500,000 rows</strong> per dataset</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Automatic training and comparison of compatible models</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Advanced explainability and AI insights</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Full PDF reports and model downloads</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>More project history and saved reports</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Priority processing</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Model Recommendation</span>
            </li>
          </ul>

          <div style={{ marginTop: 'auto' }}>
            {currentPlan === 'pro' ? (
              <div className="current-pill-tag">
                <IconCheck /> Your Current Plan
              </div>
            ) : (
              <button
                className="btn btn-primary card-cta-btn"
                onClick={() => openCheckout('pro')}
              >
                Upgrade to Pro
              </button>
            )}
          </div>
        </div>

        {/* ENTERPRISE TIER */}
        <div className={'pricing-card enterprise' + (currentPlan === 'enterprise' ? ' current' : '')}>
          <div className="card-top">
            <div>
              <div className="card-tier-name" style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#fff' }}>
                <IconBuilding style={{ width: 20, height: 20, stroke: 'var(--cyan)' }} />
                Enterprise
              </div>
              <div className="card-tier-desc">For companies and cross-functional teams.</div>
            </div>
          </div>

          <div className="card-price-wrap">
            <span className="card-price-num">₹10,000</span>
            <span className="card-price-unit">/ year</span>
          </div>

          <ul className="card-features">
            <li className="card-feature-item">
              <IconCheck /> <span><strong>All 10</strong> ML algorithms</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Custom usage limits</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Team and project management</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Admin and employee roles</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Company analysis templates</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Dataset certification and approval</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Analysis request approval workflows</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Organization-wide reports and audit logs</span>
            </li>
            <li className="card-feature-item">
              <IconCheck /> <span>Configurable deployment and data-retention policies</span>
            </li>
          </ul>

          <div style={{ marginTop: 'auto' }}>
            {currentPlan === 'enterprise' ? (
              <div className="current-pill-tag" style={{ background: 'rgba(34,211,238,0.2)', color: '#22D3EE' }}>
                <IconCheck /> Your Current Plan
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  className="btn card-cta-btn"
                  style={{ background: '#fff', color: '#0B4B47' }}
                  onClick={() => openCheckout('enterprise')}
                >
                  Upgrade to Enterprise
                </button>
                <a
                  href="mailto:sales@datanova.demo?subject=Enterprise%20Subscription%20Inquiry"
                  className="btn btn-secondary card-cta-btn"
                  style={{ background: 'rgba(255,255,255,0.08)', color: '#fff', borderColor: 'rgba(255,255,255,0.25)', fontSize: 12, padding: 8 }}
                >
                  Contact Sales
                </a>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Feature Comparison Table */}
      <div className="compare-section">
        <div className="compare-head">
          <h3>Compare All Features</h3>
          <p>Detailed matrix comparing capabilities across Free, Pro, and Enterprise tiers</p>
        </div>

        <div className="compare-card">
          <table className="compare-table">
            <thead>
              <tr>
                <th>Feature Capability</th>
                <th className="col-tier">Free</th>
                <th className="col-tier" style={{ color: 'var(--teal)' }}>Pro</th>
                <th className="col-tier" style={{ color: 'var(--emerald)' }}>Enterprise</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>ML Algorithms</strong></td>
                <td className="col-tier">5 models</td>
                <td className="col-tier"><strong>All 10 models</strong></td>
                <td className="col-tier"><strong>All 10 models</strong></td>
              </tr>
              <tr>
                <td><strong>Dataset Row Limit</strong></td>
                <td className="col-tier">10,000 rows</td>
                <td className="col-tier">500,000 rows</td>
                <td className="col-tier">Custom / Unlimited</td>
              </tr>
              <tr>
                <td><strong>Monthly Analyses</strong></td>
                <td className="col-tier">Standard</td>
                <td className="col-tier">100 / month</td>
                <td className="col-tier">Unlimited</td>
              </tr>
              <tr>
                <td><strong>Model Recommendations</strong></td>
                <td className="col-tier"><span className="check-yes"><IconCheck /></span></td>
                <td className="col-tier"><span className="check-yes"><IconCheck /></span></td>
                <td className="col-tier"><span className="check-yes"><IconCheck /></span></td>
              </tr>
              <tr>
                <td><strong>AI Explainability &amp; Insights</strong></td>
                <td className="col-tier">Basic</td>
                <td className="col-tier">Advanced (Gemini Pro)</td>
                <td className="col-tier">Advanced + Custom</td>
              </tr>
              <tr>
                <td><strong>PDF Report Generation</strong></td>
                <td className="col-tier">Limited</td>
                <td className="col-tier"><span className="check-yes"><IconCheck /></span></td>
                <td className="col-tier"><span className="check-yes"><IconCheck /></span></td>
              </tr>
              <tr>
                <td><strong>Trained Model Downloads (.json)</strong></td>
                <td className="col-tier"><span className="check-no">&times;</span></td>
                <td className="col-tier"><span className="check-yes"><IconCheck /></span></td>
                <td className="col-tier"><span className="check-yes"><IconCheck /></span></td>
              </tr>
              <tr>
                <td><strong>Team &amp; User Governance</strong></td>
                <td className="col-tier"><span className="check-no">&times;</span></td>
                <td className="col-tier"><span className="check-no">&times;</span></td>
                <td className="col-tier"><span className="check-yes"><IconCheck /></span></td>
              </tr>
              <tr>
                <td><strong>Dataset Certification Workflow</strong></td>
                <td className="col-tier"><span className="check-no">&times;</span></td>
                <td className="col-tier"><span className="check-no">&times;</span></td>
                <td className="col-tier"><span className="check-yes"><IconCheck /></span></td>
              </tr>
              <tr>
                <td><strong>Audit Logs &amp; Retention Policies</strong></td>
                <td className="col-tier"><span className="check-no">&times;</span></td>
                <td className="col-tier"><span className="check-no">&times;</span></td>
                <td className="col-tier"><span className="check-yes"><IconCheck /></span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* FAQ Accordion */}
      <div className="faq-section">
        <div className="faq-head">
          <h3>Frequently Asked Questions</h3>
          <p>Everything you need to know about Datanova billing and subscription tiers</p>
        </div>

        <div className="faq-list">
          {FAQS.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={idx} className={'faq-card' + (isOpen ? ' open' : '')}>
                <button className="faq-q" onClick={() => toggleFaq(idx)}>
                  <span>{faq.q}</span>
                  <IconChevron />
                </button>
                {isOpen && <div className="faq-a">{faq.a}</div>}
              </div>
            );
          })}
        </div>
      </div>

      {/* Checkout Modal */}
      <CheckoutModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        plan={selectedPlan}
        billing={billing}
      />
    </div>
  );
}
