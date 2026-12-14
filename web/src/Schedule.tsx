import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { BookingJson, Period, ScheduleJson, SlotJson } from "../../src/contract";
import { messages } from "../../src/messages";
import { formatPhoneDisplay, normalizePhone, sanitizeName } from "../../src/validate";
import { getBooking, getSchedule, submitBooking } from "./api";
import { clearRemembered, forgetRememberedToken, readRemembered, rememberBooking } from "./memory";

// Shown until /api/slots returns QUICK_NAMES, so the name buttons never wait on the times.
const DEFAULT_QUICK_NAMES = ["Lee", "April", "Reta", "Ethan"];

const periods: { id: Period; label: string }[] = [
  { id: "morning", label: "Morning" },
  { id: "afternoon", label: "Afternoon" },
  { id: "evening", label: "Evening" },
];

function firstOpenPeriod(slots: SlotJson[]): Period {
  for (const period of periods) {
    if (slots.some((slot) => slot.period === period.id && slot.status === "open")) return period.id;
  }
  return "morning";
}

function periodRange(slots: SlotJson[], period: Period): string {
  const matching = slots.filter((slot) => slot.period === period);
  const first = matching[0];
  const last = matching.at(-1);
  if (!first || !last) return "";
  return first === last ? first.label : `${first.label} to ${last.label}`;
}

function applyNameTo(
  name: string,
  quickNames: string[],
  setNameChoice: (value: string) => void,
  setOtherName: (value: string) => void,
) {
  if (quickNames.includes(name)) {
    setNameChoice(name);
    setOtherName("");
  } else {
    setNameChoice("other");
    setOtherName(name);
  }
}

export function Schedule({ token, onBooked }: { token?: string; onBooked: (booking: BookingJson) => void }) {
  const [schedule, setSchedule] = useState<ScheduleJson | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [day, setDay] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period | null>(null);
  const [slotIso, setSlotIso] = useState<string | null>(null);
  const [nameChoice, setNameChoice] = useState<string | null>(null);
  const [otherName, setOtherName] = useState("");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [holding, setHolding] = useState<string | null>(null);
  const [tokenOk, setTokenOk] = useState(Boolean(token));
  const [remembered] = useState(() => (token ? null : readRemembered()));
  const [rememberedToken, setRememberedToken] = useState<string | null>(() => (token ? null : (readRemembered()?.token ?? null)));
  const [rememberedSlot, setRememberedSlot] = useState<string | null>(null);
  const [fromMemory, setFromMemory] = useState(false);
  const memoryApplied = useRef(false);
  const mounted = useRef(true);
  const prefilled = useRef(false);
  const hasSchedule = useRef(false);
  const otherRef = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const phoneHintId = useId();
  const nameErrorId = useId();

  useEffect(() => {
    let cancel = false;
    if (!hasSchedule.current) setLoading(true);
    getSchedule(tokenOk && token ? token : (rememberedToken ?? undefined))
      .then((data) => {
        if (cancel) return;
        hasSchedule.current = true;
        setSchedule(data);
        setLoadError(null);
      })
      .catch(() => {
        if (!cancel) setLoadError("Times aren't available right now.");
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [token, tokenOk, reloadKey, rememberedToken]);

  useEffect(() => {
    if (!token || !schedule || prefilled.current) return;
    let cancel = false;
    getBooking(token)
      .then((booking) => {
        if (cancel || prefilled.current) return;
        prefilled.current = true;
        setTokenOk(true);
        setHolding(booking.slot);
        setSlotIso(booking.slotIso);
        if (schedule.quickNames.includes(booking.name)) {
          setNameChoice(booking.name);
        } else {
          setNameChoice("other");
          setOtherName(booking.name);
        }
        if (booking.phone) setPhone(formatPhoneDisplay(booking.phone));
      })
      .catch(() => {
        if (cancel) return;
        setTokenOk(false);
        setFormError("That signup link is not valid. You can still request a new time.");
      });
    return () => {
      cancel = true;
    };
  }, [token, schedule]);

  useEffect(() => {
    if (token || !remembered || memoryApplied.current) return;
    if (!schedule && loading) return;
    memoryApplied.current = true;
    applyNameTo(remembered.name, schedule?.quickNames ?? DEFAULT_QUICK_NAMES, setNameChoice, setOtherName);
    if (remembered.phone) setPhone(formatPhoneDisplay(remembered.phone));
    setFromMemory(true);
    if (!remembered.token) return;
    getBooking(remembered.token)
      .then((booking) => {
        if (!mounted.current) return;
        setRememberedToken(booking.token);
        setRememberedSlot(booking.slot);
      })
      .catch((error: unknown) => {
        if (!mounted.current) return;
        if (error instanceof Error && error.message === "missing") {
          forgetRememberedToken();
          setRememberedToken(null);
          setRememberedSlot(null);
        }
      });
  }, [token, remembered, schedule, loading]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (nameChoice === "other") otherRef.current?.focus();
  }, [nameChoice]);

  const activeDay =
    schedule?.days.find((item) => item.date === day) ??
    schedule?.days.find((item) => item.slots.some((slot) => slot.status === "open")) ??
    schedule?.days[0];
  const activePeriod = period ?? (activeDay ? firstOpenPeriod(activeDay.slots) : "morning");
  const visible = activeDay?.slots.filter((slot) => slot.period === activePeriod) ?? [];
  const selected = schedule?.days.flatMap((item) => item.slots).find((slot) => slot.slotIso === slotIso);
  const selectedOpen = selected?.status === "open" ? selected : undefined;
  const otherInvalid = nameChoice === "other" && otherName.trim().length > 0 && !sanitizeName(otherName);
  const displayName = nameChoice === "other" ? sanitizeName(otherName) : nameChoice;
  const ready = Boolean(displayName && selectedOpen && !otherInvalid);
  const quickNames = schedule?.quickNames ?? DEFAULT_QUICK_NAMES;
  const options = [...quickNames.map((name) => ({ id: name, label: name })), { id: "other", label: "Someone else" }];

  function choose(id: string) {
    setNameChoice(id);
    setFormError(null);
    if (id !== "other") setOtherName("");
  }

  function onNameKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const ids = options.map((option) => option.id);
    if (ids.length === 0) return;
    const current = Math.max(0, ids.indexOf(nameChoice ?? ids[0] ?? ""));
    let next = current;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (current + 1) % ids.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (current - 1 + ids.length) % ids.length;
    else return;
    event.preventDefault();
    const id = ids[next];
    if (!id) return;
    choose(id);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  }

  function forgetMe() {
    clearRemembered();
    setRememberedToken(null);
    setRememberedSlot(null);
    setFromMemory(false);
    setNameChoice(null);
    setOtherName("");
    setPhone("");
    setSlotIso(null);
    setFormError(null);
    setPhoneError(null);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || !selectedOpen || !displayName) return;
    const phoneResult = normalizePhone(phone);
    if (!phoneResult.ok) {
      setPhoneError(messages.phone);
      return;
    }
    const honeypot = website || (document.getElementById("website") as HTMLInputElement | null)?.value || "";
    lock.current = true;
    setBusy(true);
    setFormError(null);
    setPhoneError(null);
    const result = await submitBooking({
      name: displayName,
      slotIso: selectedOpen.slotIso,
      phone: phoneResult.phone,
      website: honeypot,
      token: tokenOk && token ? token : (rememberedToken ?? undefined),
    });
    lock.current = false;
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error);
      if (result.status === 409) {
        setSlotIso(null);
        setReloadKey((value) => value + 1);
      }
      return;
    }
    rememberBooking(result.booking);
    onBooked(result.booking);
  }

  const summary = busy
    ? "Sending your signup."
    : selectedOpen && displayName
      ? `Ready to submit: ${selectedOpen.fullLabel} for ${displayName}.`
      : selectedOpen
        ? `${selectedOpen.fullLabel}. Add your name to submit.`
        : displayName
          ? `${displayName}. Choose a time to submit.`
          : "Choose a time and your name to submit.";

  return (
    <form className="schedule-page" onSubmit={onSubmit} noValidate>
      <div className="sheet-body">
        <a className="back-link" href="/">Back</a>
        <h1 id="page-title" className="question" tabIndex={-1}>Which household member are you?</h1>
        <fieldset className="names names-first">
          <div className="name-options" role="radiogroup" aria-labelledby="page-title" onKeyDown={onNameKeyDown}>
            {options.map((option, index) => {
              const checked = nameChoice === option.id;
              const tabIndex = nameChoice == null ? (index === 0 ? 0 : -1) : checked ? 0 : -1;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  tabIndex={tabIndex}
                  onClick={() => choose(option.id)}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          {nameChoice === "other" && (
            <div className="field">
              <label htmlFor="guest-name">Your name</label>
              <input
                id="guest-name"
                ref={otherRef}
                value={otherName}
                autoComplete="name"
                required
                aria-required="true"
                aria-invalid={otherInvalid}
                aria-describedby={otherInvalid ? nameErrorId : undefined}
                onChange={(event) => {
                  setOtherName(event.target.value);
                  setFormError(null);
                }}
              />
              {otherInvalid && (
                <p id={nameErrorId} className="error" role="alert">{messages.name}</p>
              )}
            </div>
          )}
        </fieldset>
        {fromMemory && remembered && (
          <p className="not-me">
            <button type="button" className="text-button" onClick={forgetMe}>Not {remembered.name}?</button>
          </p>
        )}

        <h2 className="times-heading" id="times-heading">Pick a time</h2>
        {!token && rememberedToken && (
          <p className="holding" role="status">
            Changing your time{rememberedSlot ? `. You currently have ${rememberedSlot}` : ""}. It is released when this request is saved.
          </p>
        )}
        <p className="lede">Fifteen minutes with Lee. {schedule ? schedule.hoursLabel : "Times are Eastern."}</p>
        {holding && <p className="holding">You're moving the time you already have: {holding}. It is released when this request is saved.</p>}
        {loadError && (
          <p className="error" role="alert">
            {loadError} <button type="button" className="text-button" onClick={() => setReloadKey((value) => value + 1)}>Try again</button>
          </p>
        )}
        {loading && !schedule && <p role="status">Loading times…</p>}
        {schedule && activeDay && (
          <>
            <div className="days" role="group" aria-label="Day">
              {schedule.days.map((item) => (
                <button
                  key={item.date}
                  type="button"
                  className="day"
                  aria-pressed={item.date === activeDay.date}
                  aria-label={item.label}
                  onClick={() => setDay(item.date)}
                >
                  {item.shortLabel}
                </button>
              ))}
            </div>
            <div className="segmented" role="group" aria-label="Time of day">
              {periods.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={item.id === activePeriod}
                  onClick={() => setPeriod(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <p className="hint" id="period-range">
              {periods.find((item) => item.id === activePeriod)?.label}
              {periodRange(activeDay.slots, activePeriod) ? ` · ${periodRange(activeDay.slots, activePeriod)}` : ""}
            </p>
            {visible.length === 0 ? (
              <p>No {activePeriod} times are open on this day.</p>
            ) : (
              <div className="slots" role="group" aria-label={`${activeDay.label}, ${activePeriod}`} aria-describedby="period-range">
                {visible.map((slot) => {
                  const unavailable = slot.status !== "open";
                  const note = slot.status === "taken" ? "taken" : slot.status === "past" ? "passed" : "";
                  return (
                    <button
                      key={slot.slotIso}
                      type="button"
                      className="slot"
                      disabled={unavailable}
                      aria-pressed={slot.slotIso === slotIso}
                      aria-label={note ? `${activeDay.label}, ${slot.label}, ${note}` : `${activeDay.label}, ${slot.label}`}
                      onClick={() => {
                        setSlotIso(slot.slotIso);
                        setFormError(null);
                      }}
                    >
                      {slot.label}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}

        <div className="field">
          <label htmlFor="phone">Mobile phone <span className="optional">(optional)</span></label>
          <input
            id="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            aria-describedby={phoneHintId}
            aria-invalid={phoneError != null}
            onChange={(event) => {
              setPhone(event.target.value);
              setPhoneError(null);
            }}
          />
          <p id={phoneHintId} className="hint">For a confirmation text. Lee is the only person who sees this.</p>
          {phoneError && <p className="error" role="alert">{phoneError}</p>}
        </div>

        <div hidden aria-hidden="true">
          <label htmlFor="website">Website</label>
          <input
            id="website"
            name="website"
            hidden
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </div>
        {formError && <p className="error" role="alert">{formError}</p>}
      </div>
      <div className="schedule-actions">
        <p id="selection-summary" className="summary" aria-live="polite">{summary}</p>
        <button type="submit" className="button" disabled={!ready || busy} aria-describedby="selection-summary">
          {busy ? "Sending…" : "Submit"}
        </button>
      </div>
    </form>
  );
}

