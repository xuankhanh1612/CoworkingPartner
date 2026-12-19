/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Non-crypto Game Portal Ops panel (Credit Card, Bank Transfer, Portal Credits only).

import React, { useMemo, useState } from 'react';
import {
  GAME_PORTAL_ORDERS,
  NON_CRYPTO_RAILS,
  evaluateB2bPricing,
  evaluateVoodooGate,
  type FiatPaymentRail,
  type GamePortalOrder,
} from '../lib/coCreator.ts';
import type { CoCreatorStrings } from '../lib/coCreatorI18n.ts';

interface GamePortalPanelProps {
  strings: CoCreatorStrings['ops'];
  onApplyToPrompt: (snippet: string) => void;
}

type OpsSubTab = 'ledger' | 'pricing' | 'gate';
type RailFilter = 'ALL' | 'DELAYED' | FiatPaymentRail;

export function GamePortalPanel({ strings, onApplyToPrompt }: GamePortalPanelProps) {
  const [subTab, setSubTab] = useState<OpsSubTab>('ledger');
  const [orders, setOrders] = useState<GamePortalOrder[]>(() => [...GAME_PORTAL_ORDERS]);
  const [railFilter, setRailFilter] = useState<RailFilter>('ALL');

  // B2B Pricing calculator (fiat rails only)
  const [sessionsCount, setSessionsCount] = useState(50);
  const [testerRewardUsd, setTesterRewardUsd] = useState(4.5);
  const [studioPricePerSession, setStudioPricePerSession] = useState(12.0);
  const [payoutRail, setPayoutRail] = useState<'bank-transfer' | 'credit-card'>('bank-transfer');

  // Voodoo quality gate thresholds
  const [crashRate, setCrashRate] = useState(1.2);
  const [completionRate, setCompletionRate] = useState(72);
  const [d1Retention, setD1Retention] = useState(34);
  const [avgSessionMin, setAvgSessionMin] = useState(5.2);

  const totalRevenue = useMemo(
    () => orders.reduce((acc, o) => acc + o.amount, 0),
    [orders],
  );
  const delayedCount = useMemo(
    () => orders.filter((o) => o.status === 'Delayed').length,
    [orders],
  );
  const filteredOrders = useMemo(() => {
    if (railFilter === 'ALL') return orders;
    if (railFilter === 'DELAYED') return orders.filter((o) => o.status === 'Delayed');
    return orders.filter((o) => o.rail === railFilter);
  }, [orders, railFilter]);

  const pricing = useMemo(
    () =>
      evaluateB2bPricing({
        sessionsCount,
        testerRewardUsd,
        studioPricePerSession,
        payoutRail,
      }),
    [sessionsCount, testerRewardUsd, studioPricePerSession, payoutRail],
  );

  const gate = useMemo(
    () =>
      evaluateVoodooGate({
        crashRate,
        completionRate,
        d1Retention,
        avgSessionMin,
      }),
    [crashRate, completionRate, d1Retention, avgSessionMin],
  );

  const reconcileOne = (orderId: string) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: 'Settled',
              rating: 5,
              receiptRef: `rcpt_verified_${orderId.slice(-4)}`,
            }
          : o,
      ),
    );
  };

  const reconcileAll = () => {
    setOrders((prev) =>
      prev.map((o) =>
        o.status === 'Delayed'
          ? {
              ...o,
              status: 'Settled',
              rating: 5,
              receiptRef: `rcpt_verified_${o.id.slice(-4)}`,
            }
          : o,
      ),
    );
  };

  const handleApplySpecs = () => {
    const railLabel = payoutRail === 'bank-transfer' ? 'Bank Transfer' : 'Credit Card';
    const summary = [
      `B2B Plan: ${sessionsCount} sessions @ $${studioPricePerSession.toFixed(2)}/session via ${railLabel}`,
      `Net margin: $${pricing.netMargin.toFixed(2)} (${pricing.marginPercent}%)`,
      `Voodoo Gate: ${gate.passed ? 'PASS' : 'HOLD'} (crash ${crashRate}%, completion ${completionRate}%, D1 ${d1Retention}%, avg ${avgSessionMin}m)`,
      `Ledger: ${orders.length} fiat orders, $${totalRevenue.toFixed(2)} gross, ${delayedCount} delayed`,
    ].join(' | ');
    onApplyToPrompt(summary);
  };

  return (
    <section className="cc-ops" aria-label={strings.title}>
      <div className="cc-ops-header">
        <div>
          <h3 className="cc-ops-title">{strings.title}</h3>
          <p className="cc-ops-subtitle">{strings.subtitle}</p>
        </div>
        <div className="cc-ops-subtabs" role="tablist" aria-label={strings.title}>
          {(['ledger', 'pricing', 'gate'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={subTab === tab}
              className={`cc-ops-subtab ${subTab === tab ? 'cc-ops-subtab--active' : ''}`}
              onClick={() => setSubTab(tab)}
            >
              {strings.subTabs[tab]}
            </button>
          ))}
        </div>
      </div>

      <div className="cc-kpi-grid">
        <div className="cc-kpi-cell">
          <span className="cc-kpi-label">{strings.kpis.totalRevenue}</span>
          <strong className="cc-kpi-value">${totalRevenue.toFixed(2)}</strong>
        </div>
        <div className="cc-kpi-cell">
          <span className="cc-kpi-label">{strings.kpis.ordersCount}</span>
          <strong className="cc-kpi-value">{orders.length}</strong>
        </div>
        <div className="cc-kpi-cell">
          <span className="cc-kpi-label">{strings.kpis.delayedOrders}</span>
          <strong className={`cc-kpi-value ${delayedCount > 0 ? 'cc-text-warn' : 'cc-text-ok'}`}>
            {delayedCount}
          </strong>
        </div>
        <div className="cc-kpi-cell">
          <span className="cc-kpi-label">{strings.kpis.paymentRails}</span>
          <strong className="cc-kpi-value cc-kpi-value--sm">Card, bank transfer, credits</strong>
        </div>
      </div>

      {subTab === 'ledger' && (
        <div className="cc-ops-body">
          <div className="cc-ops-toolbar">
            <div className="cc-filter-group">
              <button
                type="button"
                className={`cc-filter-btn ${railFilter === 'ALL' ? 'cc-filter-btn--active' : ''}`}
                onClick={() => setRailFilter('ALL')}
              >
                {strings.filterAll}
              </button>
              <button
                type="button"
                className={`cc-filter-btn ${railFilter === 'DELAYED' ? 'cc-filter-btn--active' : ''}`}
                onClick={() => setRailFilter('DELAYED')}
              >
                {strings.filterDelayed} ({delayedCount})
              </button>
              {NON_CRYPTO_RAILS.map((rail) => (
                <button
                  key={rail}
                  type="button"
                  className={`cc-filter-btn ${railFilter === rail ? 'cc-filter-btn--active' : ''}`}
                  onClick={() => setRailFilter(rail)}
                >
                  {rail}
                </button>
              ))}
            </div>
            {delayedCount > 0 && (
              <button type="button" className="cc-btn cc-btn--accent" onClick={reconcileAll}>
                {strings.reconcileAllBtn}
              </button>
            )}
          </div>

          <div className="cc-table-wrap">
            <table className="cc-table">
              <thead>
                <tr>
                  <th>{strings.tableHeaders.id}</th>
                  <th>{strings.tableHeaders.city}</th>
                  <th>{strings.tableHeaders.item}</th>
                  <th>{strings.tableHeaders.rail}</th>
                  <th>{strings.tableHeaders.amount}</th>
                  <th>{strings.tableHeaders.status}</th>
                  <th>{strings.tableHeaders.action}</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((order) => (
                  <tr key={order.id}>
                    <td className="cc-mono">{order.id}</td>
                    <td>{order.city}</td>
                    <td>
                      <div className="cc-table-item">{order.item}</div>
                      <div className="cc-table-sub">{order.game}</div>
                    </td>
                    <td>{order.rail}</td>
                    <td className="cc-mono">${order.amount.toFixed(2)}</td>
                    <td>
                      <span
                        className={`cc-status-tag ${order.status === 'Settled' ? 'cc-status-tag--ok' : 'cc-status-tag--warn'}`}
                      >
                        {order.status === 'Settled' ? strings.statusSettled : strings.statusDelayed}
                      </span>
                    </td>
                    <td>
                      {order.status === 'Delayed' ? (
                        <button
                          type="button"
                          className="cc-btn cc-btn--xs"
                          onClick={() => reconcileOne(order.id)}
                        >
                          {strings.reconcileOneBtn}
                        </button>
                      ) : (
                        <span className="cc-mono cc-muted-sm">{order.receiptRef}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'pricing' && (
        <div className="cc-ops-split">
          <div className="cc-form-grid">
            <label className="cc-field">
              <span>{strings.pricingSessions}: <strong>{sessionsCount}</strong></span>
              <input
                type="range"
                min={10}
                max={200}
                step={5}
                value={sessionsCount}
                onChange={(e) => setSessionsCount(Number(e.target.value))}
              />
            </label>
            <label className="cc-field">
              <span>{strings.pricingReward}: <strong>${testerRewardUsd.toFixed(2)}</strong></span>
              <input
                type="range"
                min={2}
                max={15}
                step={0.5}
                value={testerRewardUsd}
                onChange={(e) => setTesterRewardUsd(Number(e.target.value))}
              />
            </label>
            <label className="cc-field">
              <span>{strings.pricingStudioPrice}: <strong>${studioPricePerSession.toFixed(2)}</strong></span>
              <input
                type="range"
                min={6}
                max={35}
                step={0.5}
                value={studioPricePerSession}
                onChange={(e) => setStudioPricePerSession(Number(e.target.value))}
              />
            </label>
            <label className="cc-field">
              <span>{strings.pricingRail}</span>
              <select
                className="cc-select"
                value={payoutRail}
                onChange={(e) => setPayoutRail(e.target.value as 'bank-transfer' | 'credit-card')}
              >
                <option value="bank-transfer">{strings.bankTransferLabel}</option>
                <option value="credit-card">{strings.creditCardLabel}</option>
              </select>
            </label>
          </div>

          <div className="cc-summary-panel">
            <div className="cc-summary-row">
              <span>{strings.pricingGross}</span>
              <strong className="cc-mono">${pricing.grossRevenue.toFixed(2)}</strong>
            </div>
            <div className="cc-summary-row">
              <span>{strings.pricingPayouts}</span>
              <span className="cc-mono">-${pricing.testerPayouts.toFixed(2)}</span>
            </div>
            <div className="cc-summary-row">
              <span>{strings.pricingFee}</span>
              <span className="cc-mono">-${pricing.railFee.toFixed(2)}</span>
            </div>
            <div className="cc-summary-row cc-summary-row--total">
              <span>{strings.pricingNet}</span>
              <strong className={`cc-mono ${pricing.netMargin >= 0 ? 'cc-text-ok' : 'cc-text-danger'}`}>
                ${pricing.netMargin.toFixed(2)} ({pricing.marginPercent}%)
              </strong>
            </div>
            <button type="button" className="cc-btn cc-btn--accent" onClick={handleApplySpecs}>
              {strings.applySpecsBtn}
            </button>
          </div>
        </div>
      )}

      {subTab === 'gate' && (
        <div className="cc-ops-split">
          <div className="cc-form-grid">
            <label className="cc-field">
              <span>{strings.gateCrash}: <strong className={gate.checks.crashOk ? 'cc-text-ok' : 'cc-text-danger'}>{crashRate.toFixed(1)}%</strong></span>
              <input
                type="range"
                min={0.1}
                max={4.0}
                step={0.1}
                value={crashRate}
                onChange={(e) => setCrashRate(Number(e.target.value))}
              />
            </label>
            <label className="cc-field">
              <span>{strings.gateCompletion}: <strong className={gate.checks.completionOk ? 'cc-text-ok' : 'cc-text-danger'}>{completionRate}%</strong></span>
              <input
                type="range"
                min={30}
                max={100}
                step={1}
                value={completionRate}
                onChange={(e) => setCompletionRate(Number(e.target.value))}
              />
            </label>
            <label className="cc-field">
              <span>{strings.gateRetention}: <strong className={gate.checks.retentionOk ? 'cc-text-ok' : 'cc-text-danger'}>{d1Retention}%</strong></span>
              <input
                type="range"
                min={10}
                max={65}
                step={1}
                value={d1Retention}
                onChange={(e) => setD1Retention(Number(e.target.value))}
              />
            </label>
            <label className="cc-field">
              <span>{strings.gateSession}: <strong className={gate.checks.sessionOk ? 'cc-text-ok' : 'cc-text-danger'}>{avgSessionMin.toFixed(1)} min</strong></span>
              <input
                type="range"
                min={1.0}
                max={12.0}
                step={0.1}
                value={avgSessionMin}
                onChange={(e) => setAvgSessionMin(Number(e.target.value))}
              />
            </label>
          </div>

          <div className={`cc-gate-banner ${gate.passed ? 'cc-gate-banner--pass' : 'cc-gate-banner--hold'}`}>
            <div className="cc-gate-score">{gate.score}/100</div>
            <div className="cc-gate-verdict">
              {gate.passed ? strings.gatePass : strings.gateHold}
            </div>
            <button type="button" className="cc-btn cc-btn--accent" onClick={handleApplySpecs}>
              {strings.applySpecsBtn}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
