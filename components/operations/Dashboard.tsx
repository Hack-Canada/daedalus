"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock3,
  Database,
  LockKeyhole,
  RefreshCw,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";

import type { Observations } from "@/lib/ops/collect";
import {
  effectiveServices,
  metricDefinitions,
  metricIds,
  modeDescriptions,
  modes,
  providerLabels,
  providers,
  serviceLabels,
  services,
  type Alert,
  type ControlState,
  type Metric,
  type MetricId,
  type OpsConfig,
  type Provider,
} from "@/lib/ops/model";
import type { AuditEntry } from "@/lib/ops/store";

import styles from "./Dashboard.module.css";

type Snapshot = {
  control: ControlState;
  observations: Observations;
  alerts: Alert[];
  audit: AuditEntry[] | null;
  canWrite: boolean;
};
const date = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
function age(value: string | null, now: number) {
  if (!value) return "Not checked";
  const seconds = Math.max(0, Math.floor((now - Date.parse(value)) / 1000));
  return seconds < 60
    ? "Just checked"
    : seconds < 3600
      ? `${Math.floor(seconds / 60)} min ago`
      : `${Math.floor(seconds / 3600)} hr ago`;
}
function number(value: number, id: MetricId) {
  const unit = metricDefinitions[id][2];
  if (unit === "usd")
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 2,
    }).format(value);
  if (unit === "bytes")
    return value >= 1073741824
      ? `${(value / 1073741824).toFixed(2)} GiB`
      : value >= 1048576
        ? `${(value / 1048576).toFixed(1)} MiB`
        : `${value.toLocaleString()} B`;
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)}${unit === "hours" ? " hr" : unit === "minutes" ? " min" : unit === "seconds" ? " sec" : unit === "perSecond" ? " / sec" : unit === "milliseconds" ? " ms" : unit === "percent" ? "%" : ""}`;
}
function MetricRow({
  metric,
  now,
  threshold,
}: {
  metric: Metric;
  now: number;
  threshold?: OpsConfig["thresholds"][MetricId];
}) {
  const stale =
    now - Date.parse(metric.observedAt) > (metric.maxAgeSeconds ?? 300) * 1000;
  const max = metric.limit ?? threshold?.critical;
  const percent = max
    ? Math.max(0, Math.min(100, (metric.value / max) * 100))
    : null;
  return (
    <div className={styles.metric}>
      <div className={styles.metricTop}>
        <span>
          {metric.costBasis === "configured-rates"
            ? "Estimated usage cost"
            : metric.costBasis === "provider-estimate"
              ? "Provider estimated cost"
              : metricDefinitions[metric.id][1]}
        </span>
        <strong>{number(metric.value, metric.id)}</strong>
      </div>
      {percent !== null && (
        <div
          className={styles.bar}
          role="meter"
          aria-label={metricDefinitions[metric.id][1]}
          aria-valuenow={max ? Math.min(metric.value, max) : metric.value}
          aria-valuemin={0}
          aria-valuemax={max}
        >
          <span style={{ width: `${percent}%` }} data-high={percent >= 80} />
        </div>
      )}
      <div className={styles.metricMeta}>
        <span>
          {metric.limit
            ? `of ${number(metric.limit, metric.id)} quota`
            : threshold
              ? `Alert at ${number(threshold.warning, metric.id)}`
              : metric.source === "database"
                ? "Current database snapshot"
                : `${date(metric.periodStart)} – ${date(metric.periodEnd)}`}
        </span>
        <span data-stale={stale}>
          {stale ? "Stale · " : ""}
          {age(metric.observedAt, now)}
        </span>
      </div>
      <p className={styles.metricMeta}>
        {metric.source}{" "}
        {metric.scope ? `· ${metric.scope.replaceAll("-", " ")}` : ""}
        {metric.costBasis === "configured-rates"
          ? " · configured rates, excludes invoice adjustments"
          : ""}
      </p>
      {metric.source !== "database" && (metric.limit || threshold) && (
        <p className={styles.metricMeta}>
          {date(metric.periodStart)} – {date(metric.periodEnd)}
        </p>
      )}
    </div>
  );
}
export function OperationsDashboard() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [draft, setDraft] = useState<OpsConfig | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [metricId, setMetricId] = useState<MetricId>("queue.oldest");
  const [warning, setWarning] = useState("");
  const [critical, setCritical] = useState("");
  const [filter, setFilter] = useState<"all" | "attention">("all");
  const dirty = !!(
    draft &&
    snapshot &&
    JSON.stringify(draft) !== JSON.stringify(snapshot.control.config)
  );
  const refresh = useCallback(async (replaceDraft = false) => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/operations", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error ?? "Could not load operations.");
      setSnapshot(data);
      if (replaceDraft) {
        setDraft(data.control.config);
        setRevision(data.control.revision);
        setConfirmed(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load operations.");
    } finally {
      setLoading(false);
      setNow(Date.now());
    }
  }, []);
  useEffect(() => {
    void refresh(true);
  }, [refresh]);
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
      if (!document.hidden && !dirty && !saving) void refresh(true);
    }, 60000);
    return () => clearInterval(timer);
  }, [dirty, saving, refresh]);
  const editable =
    snapshot?.canWrite && snapshot.control.store === "ready" && !saving;
  const preview = draft ? effectiveServices(draft, {}) : null;
  async function save() {
    if (!draft || !confirmed || !editable) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/operations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: draft, revision, reason }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error ?? "Could not save controls.");
      setReason("");
      setConfirmed(false);
      setNotice(
        `Saved revision ${data.revision}. All server instances apply changes within five seconds.`,
      );
      await refresh(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save controls.");
    } finally {
      setSaving(false);
    }
  }
  function addThreshold() {
    const w = Number(warning),
      c = Number(critical);
    if (
      !draft ||
      !warning.trim() ||
      !critical.trim() ||
      !Number.isFinite(w) ||
      !Number.isFinite(c) ||
      w < 0 ||
      c <= w
    ) {
      setError("Set a nonnegative warning and a higher critical threshold.");
      return;
    }
    setDraft({
      ...draft,
      thresholds: {
        ...draft.thresholds,
        [metricId]: { warning: w, critical: c },
      },
    });
    setWarning("");
    setCritical("");
    setConfirmed(false);
  }
  const alertCount = snapshot?.alerts.length ?? 0;
  const knownCosts =
    snapshot?.observations.metrics.filter(
      (m) => metricDefinitions[m.id][2] === "usd",
    ) ?? [];
  return (
    <div className={styles.shell}>
      <aside className={styles.rail}>
        <a href="/" className={styles.back}>
          <ArrowLeft size={16} /> Portal
        </a>
        <a href="#overview" className={styles.brand}>
          Hack Canada<span>Operations</span>
        </a>
        <nav aria-label="Operations sections">
          <a href="#overview">
            <Activity size={18} /> Overview
          </a>
          <a href="#alerts">
            <AlertTriangle size={18} /> Alerts{" "}
            <span className={styles.count}>{alertCount}</span>
          </a>
          <a href="#controls">
            <SlidersHorizontal size={18} /> Service controls
          </a>
          <a href="#audit">
            <Clock3 size={18} /> Change history
          </a>
        </nav>
        <div className={styles.railFoot}>
          <LockKeyhole size={16} />
          <p>
            Private organizer workspace
            <br />
            <span>
              {snapshot?.canWrite ? "Administrator access" : "Read-only access"}
            </span>
          </p>
        </div>
      </aside>
      <main className={styles.main} id="overview">
        <header className={styles.header}>
          <div>
            <h1>Event operations</h1>
            <p>Watch capacity. Keep the event moving.</p>
          </div>
          <button
            className={styles.button}
            onClick={() => void refresh(!dirty)}
            disabled={loading || saving}
          >
            <RefreshCw size={16} className={loading ? styles.spin : ""} />
            {loading ? "Checking…" : "Refresh"}
          </button>
        </header>
        <div aria-live="polite">
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          {notice && (
            <p className={styles.notice}>
              <CheckCircle2 size={18} />
              {notice}
            </p>
          )}
        </div>
        {!snapshot ? (
          <div className={styles.empty}>
            <Database size={30} />
            <h2>
              {loading
                ? "Checking connected services"
                : "Operations could not be loaded"}
            </h2>
            <p>
              {loading
                ? "Only configured, read-only adapters are queried."
                : "Check your session and operator enrollment, then refresh."}
            </p>
          </div>
        ) : (
          <>
            <section
              className={styles.command}
              aria-label="Current operations mode"
            >
              <div className={styles.modeIcon}>
                <ShieldCheck size={28} />
              </div>
              <div>
                <span className={styles.modeLabel}>
                  {snapshot.control.store === "unavailable"
                    ? "Essential fallback"
                    : `${snapshot.control.config.mode[0].toUpperCase()}${snapshot.control.config.mode.slice(1)} mode`}
                </span>
                <p>
                  {snapshot.control.store === "unconfigured"
                    ? "Control store not configured. Environment restrictions still apply."
                    : snapshot.control.forced
                      ? "Environment restrictions are active. Effective service states are shown below."
                      : "Core event services stay enabled in every mode."}
                </p>
              </div>
              <div className={styles.core}>
                <span>
                  <Check size={14} /> Scores & clocks
                </span>
                <span>
                  <Check size={14} /> Check-in & sign-in
                </span>
                <span>
                  <Check size={14} /> Submissions & schedule
                </span>
              </div>
            </section>
            <div className={styles.summary}>
              <span>
                <Clock3 size={15} /> Collected{" "}
                {age(snapshot.observations.collectedAt, now).toLowerCase()} ·
                refreshes every minute while visible
              </span>
              <span>
                {knownCosts.length
                  ? `${knownCosts.length} cost ${knownCosts.length === 1 ? "observation" : "observations"}; basis and scope shown below`
                  : "No cost observations · check provider integrations below"}
              </span>
            </div>
            <section id="alerts" className={styles.section}>
              <div className={styles.sectionHeading}>
                <h2>
                  Needs attention{" "}
                  <span className={styles.count}>{alertCount}</span>
                </h2>
                <span>In-app alerts only</span>
              </div>
              {alertCount ? (
                <div className={styles.alerts}>
                  {snapshot.alerts.map((alert) => (
                    <article
                      className={styles.alert}
                      data-severity={alert.severity}
                      key={alert.key}
                    >
                      <AlertTriangle size={18} />
                      <div>
                        <h3>{alert.title}</h3>
                        <p>{alert.detail}</p>
                      </div>
                      <span>{alert.severity}</span>
                    </article>
                  ))}
                </div>
              ) : (
                <div className={styles.quiet}>
                  <CheckCircle2 size={20} />
                  <div>
                    <strong>No alerts from connected sources</strong>
                    <p>
                      Unconfigured services are listed below. Missing
                      observations are never treated as healthy.
                    </p>
                  </div>
                </div>
              )}
            </section>
            <section
              className={styles.section}
              aria-label="Usage and availability"
            >
              <div className={styles.sectionHeading}>
                <div>
                  <h2>Usage & availability</h2>
                  <p>
                    Each source keeps its own observation time and billing
                    period.
                  </p>
                </div>
                <div
                  className={styles.filters}
                  role="group"
                  aria-label="Filter services"
                >
                  <button
                    aria-pressed={filter === "all"}
                    onClick={() => setFilter("all")}
                  >
                    All services
                  </button>
                  <button
                    aria-pressed={filter === "attention"}
                    onClick={() => setFilter("attention")}
                  >
                    Needs setup or attention
                  </button>
                </div>
              </div>
              <div className={styles.providers}>
                {providers
                  .filter(
                    (provider) =>
                      filter === "all" ||
                      snapshot.observations.capabilities.find(
                        (c) => c.provider === provider,
                      )?.status !== "available" ||
                      snapshot.alerts.some((a) => a.key.startsWith(provider)),
                  )
                  .map((provider) => {
                    const cap = snapshot.observations.capabilities.find(
                      (c) => c.provider === provider,
                    )!;
                    const metrics = snapshot.observations.metrics.filter(
                      (m) => metricDefinitions[m.id][0] === provider,
                    );
                    const stale =
                      cap.checkedAt &&
                      now - Date.parse(cap.checkedAt) >
                        (cap.maxAgeSeconds ?? 300) * 1000;
                    return (
                      <article className={styles.provider} key={provider}>
                        <div className={styles.providerHead}>
                          <h3>{providerLabels[provider]}</h3>
                          <span
                            className={styles.status}
                            data-status={stale ? "stale" : cap.status}
                          >
                            {stale
                              ? "Stale"
                              : cap.status === "available"
                                ? "Observed"
                                : cap.status === "unconfigured"
                                  ? "Not configured"
                                  : "Check failed"}
                          </span>
                        </div>
                        <p className={styles.providerDetail}>{cap.detail}</p>
                        {metrics.length ? (
                          metrics.map((metric) => (
                            <MetricRow
                              metric={metric}
                              key={metric.id}
                              now={now}
                              threshold={
                                snapshot.control.config.thresholds[metric.id]
                              }
                            />
                          ))
                        ) : (
                          <p className={styles.noMetric}>
                            {cap.status === "available"
                              ? "No usage measurements reported."
                              : "Usage and cost unavailable."}
                          </p>
                        )}
                        {snapshot.observations.usage.filter(
                          (u) => u.provider === provider,
                        ).length > 0 && (
                          <details className={styles.metered}>
                            <summary>Metered usage</summary>
                            {snapshot.observations.usage
                              .filter((u) => u.provider === provider)
                              .map((u) => (
                                <div key={`${u.name}-${u.unit}`}>
                                  <span>{u.name}</span>
                                  <strong>
                                    {new Intl.NumberFormat(undefined, {
                                      maximumFractionDigits: 4,
                                    }).format(u.value)}{" "}
                                    {u.unit}
                                  </strong>
                                  <small>
                                    {date(u.periodStart)} – {date(u.periodEnd)}
                                  </small>
                                </div>
                              ))}
                          </details>
                        )}
                        {snapshot.observations.integrations
                          .filter((i) => i.provider === provider)
                          .map((integration) => (
                            <div
                              className={styles.integration}
                              key={integration.key}
                            >
                              <strong>
                                {integration.status === "ready"
                                  ? "Connected"
                                  : integration.status === "unconfigured"
                                    ? "Not configured"
                                    : "Check failed"}
                              </strong>
                              <p>{integration.detail}</p>
                              <small>{age(integration.checkedAt, now)}</small>
                            </div>
                          ))}
                        <footer>
                          {age(cap.checkedAt, now)}
                          {metrics.some((m) => m.source === "telemetry")
                            ? " · Telemetry adapter"
                            : metrics.some((m) => m.source === "database")
                              ? " · Read-only database"
                              : ""}
                        </footer>
                      </article>
                    );
                  })}
              </div>
            </section>
            <section id="controls" className={styles.section}>
              <div className={styles.sectionHeading}>
                <div>
                  <h2>Service controls</h2>
                  <p>Pause optional work without closing the event.</p>
                </div>
                <span
                  className={styles.status}
                  data-status={
                    snapshot.control.store === "ready"
                      ? "available"
                      : "unconfigured"
                  }
                >
                  {snapshot.canWrite
                    ? `Control store: ${snapshot.control.store}`
                    : "Organizer · read only"}
                </span>
              </div>
              {draft && (
                <div className={styles.controlPanel}>
                  <fieldset disabled={!editable} className={styles.fieldset}>
                    <legend>Operating mode</legend>
                    <div className={styles.modeChoices}>
                      {modes.map((mode) => (
                        <label key={mode} data-selected={draft.mode === mode}>
                          <input
                            type="radio"
                            name="mode"
                            value={mode}
                            checked={draft.mode === mode}
                            onChange={() => {
                              setDraft({ ...draft, mode });
                              setConfirmed(false);
                            }}
                          />
                          <span>
                            <strong>
                              {mode[0].toUpperCase() + mode.slice(1)}
                            </strong>
                            <small>{modeDescriptions[mode]}</small>
                          </span>
                        </label>
                      ))}
                    </div>
                    <div className={styles.serviceRows}>
                      {services.map((service) => (
                        <label key={service} className={styles.serviceRow}>
                          <div>
                            <strong>{serviceLabels[service]}</strong>
                            <span>
                              {preview?.[service]
                                ? "Allowed by selected mode"
                                : draft.disabled.includes(service)
                                  ? "Individually paused"
                                  : "Paused by selected mode"}
                            </span>
                          </div>
                          <span
                            className={styles.effective}
                            data-enabled={snapshot.control.effective[service]}
                          >
                            {snapshot.control.effective[service]
                              ? "Running"
                              : "Paused"}
                          </span>
                          <span className={styles.pause}>
                            <input
                              type="checkbox"
                              checked={draft.disabled.includes(service)}
                              onChange={(e) => {
                                setDraft({
                                  ...draft,
                                  disabled: e.target.checked
                                    ? [...draft.disabled, service]
                                    : draft.disabled.filter(
                                        (s) => s !== service,
                                      ),
                                });
                                setConfirmed(false);
                              }}
                            />
                            Pause
                          </span>
                        </label>
                      ))}
                    </div>
                    <div className={styles.thresholds}>
                      <h3>Alert thresholds</h3>
                      <p>
                        Absolute values in the metric’s unit. Reported quota
                        usage also alerts at 80% and 95%. Stale observations
                        pause threshold evaluation.
                      </p>
                      <div className={styles.thresholdList}>
                        {Object.entries(draft.thresholds).map(([id, t]) => (
                          <div key={id}>
                            <span>
                              {
                                providerLabels[
                                  metricDefinitions[
                                    id as MetricId
                                  ][0] as Provider
                                ]
                              }{" "}
                              · {metricDefinitions[id as MetricId][1]}{" "}
                              <small>
                                Warning {t.warning} / Critical {t.critical}
                              </small>
                            </span>
                            <button
                              type="button"
                              className={styles.textButton}
                              onClick={() => {
                                const thresholds = { ...draft.thresholds };
                                delete thresholds[id as MetricId];
                                setDraft({ ...draft, thresholds });
                              }}
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                      <div className={styles.thresholdForm}>
                        <label>
                          Metric
                          <select
                            value={metricId}
                            onChange={(e) =>
                              setMetricId(e.target.value as MetricId)
                            }
                          >
                            {metricIds.map((id) => (
                              <option key={id} value={id}>
                                {providerLabels[metricDefinitions[id][0]]} ·{" "}
                                {metricDefinitions[id][1]} (
                                {metricDefinitions[id][2]})
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Warning
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={warning}
                            onChange={(e) => setWarning(e.target.value)}
                          />
                        </label>
                        <label>
                          Critical
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={critical}
                            onChange={(e) => setCritical(e.target.value)}
                          />
                        </label>
                        <button
                          type="button"
                          className={styles.button}
                          onClick={addThreshold}
                        >
                          <Settings2 size={16} />
                          Set threshold
                        </button>
                      </div>
                    </div>
                    <div className={styles.saveArea}>
                      <label className={styles.reason}>
                        Reason for change
                        <input
                          maxLength={240}
                          minLength={8}
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          placeholder="Describe the operational reason. Do not include personal data."
                        />
                      </label>
                      <label className={styles.confirm}>
                        <input
                          type="checkbox"
                          checked={confirmed}
                          onChange={(e) => setConfirmed(e.target.checked)}
                        />
                        I reviewed the mode, pauses and thresholds. Save this
                        change to the audit log.
                      </label>
                      <div className={styles.saveFoot}>
                        <span>
                          {dirty
                            ? `Unsaved changes · based on revision ${revision}`
                            : `Revision ${revision} · no unsaved changes`}
                        </span>
                        <button
                          className={styles.primary}
                          type="button"
                          disabled={
                            !dirty ||
                            !confirmed ||
                            reason.trim().length < 8 ||
                            saving
                          }
                          onClick={() => void save()}
                        >
                          {saving ? "Saving…" : "Save operational controls"}
                        </button>
                      </div>
                    </div>
                  </fieldset>
                  {!editable && (
                    <p className={styles.controlNote}>
                      {snapshot.control.store !== "ready"
                        ? "Configure and initialize the independent control database before saving. Environment restrictions are configured by deployment."
                        : "Only enrolled administrators can change controls. Organizers can view service states and history."}
                    </p>
                  )}
                  {snapshot.control.forced && (
                    <p className={styles.controlNote}>
                      Environment restrictions take priority. Saving normal mode
                      cannot reopen a service paused by deployment
                      configuration.
                    </p>
                  )}
                </div>
              )}
            </section>
            <section id="audit" className={styles.section}>
              <div className={styles.sectionHeading}>
                <h2>Change history</h2>
                <span>Latest 20 changes</span>
              </div>
              {snapshot.audit === null ? (
                <p className={styles.error}>
                  Audit history could not be loaded. Check the independent
                  control store.
                </p>
              ) : snapshot.audit.length ? (
                <ol className={styles.audit}>
                  {snapshot.audit.map((entry) => (
                    <li key={entry.revision}>
                      <div className={styles.auditMark}>{entry.revision}</div>
                      <div>
                        <h3>
                          {entry.before.mode} → {entry.after.mode}
                          <span>{date(entry.createdAt)}</span>
                        </h3>
                        <p>{entry.reason}</p>
                        <small>
                          Operator {entry.actor} · {entry.after.disabled.length}{" "}
                          individual pauses ·{" "}
                          {Object.keys(entry.after.thresholds).length}{" "}
                          thresholds
                        </small>
                        <details>
                          <summary>View saved configuration</summary>
                          <pre>{JSON.stringify(entry.after, null, 2)}</pre>
                        </details>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className={styles.quiet}>
                  <Clock3 size={20} />
                  <p>No operational changes have been recorded.</p>
                </div>
              )}
            </section>
            <footer className={styles.footer}>
              <ShieldCheck size={16} />
              <p>
                Measurements contain aggregates only. This dashboard sends no
                notifications and cannot change provider plans, billing or
                infrastructure.
              </p>
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
