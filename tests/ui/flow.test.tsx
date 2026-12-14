// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { BookingJson, ScheduleJson } from "../../src/contract";
import { App } from "../../web/src/App";

const token = "11111111-1111-4111-8111-111111111111";

const schedule: ScheduleJson = {
  timeZone: "America/New_York",
  datesLabel: "Wednesday, December 9 and Thursday, December 10, 2026",
  hoursLabel: "9:00 AM to 7:45 PM Eastern",
  quickNames: ["Alex", "Jordan", "Riley", "Casey"],
  hostName: "Alex",
  placeName: "the household",
  placeDetail: "",
  days: [
    {
      date: "2026-12-09",
      label: "Wednesday, December 9",
      shortLabel: "Wed Dec 9",
      slots: [
        { slotIso: "2026-12-09T09:00:00-05:00", label: "9:00 AM", fullLabel: "Wed Dec 9, 9:00 AM ET", period: "morning", status: "past" },
        { slotIso: "2026-12-09T15:15:00-05:00", label: "3:15 PM", fullLabel: "Wed Dec 9, 3:15 PM ET", period: "afternoon", status: "open" },
        { slotIso: "2026-12-09T15:30:00-05:00", label: "3:30 PM", fullLabel: "Wed Dec 9, 3:30 PM ET", period: "afternoon", status: "taken" },
        { slotIso: "2026-12-09T17:00:00-05:00", label: "5:00 PM", fullLabel: "Wed Dec 9, 5:00 PM ET", period: "evening", status: "open" },
      ],
    },
    {
      date: "2026-12-10",
      label: "Thursday, December 10",
      shortLabel: "Thu Dec 10",
      slots: [
        { slotIso: "2026-12-10T10:00:00-05:00", label: "10:00 AM", fullLabel: "Thu Dec 10, 10:00 AM ET", period: "morning", status: "open" },
      ],
    },
  ],
};

let saved: BookingJson | null = null;

function installApi() {
  saved = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname === "/api/slots") return Response.json(schedule);
      if (url.pathname === `/api/bookings/${token}` && init?.method !== "POST") {
        if (!saved) return Response.json({ error: "missing" }, { status: 404 });
        return Response.json(saved);
      }
      if (url.pathname === "/api/bookings" && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { name: string; slotIso: string; phone?: string; token?: string; website?: string };
        const slot = schedule.days.flatMap((day) => day.slots).find((item) => item.slotIso === body.slotIso);
        saved = {
          token: body.token ?? token,
          name: body.name,
          slot: slot?.fullLabel ?? body.slotIso,
          slotIso: body.slotIso,
          phone: body.phone ?? null,
        };
        return Response.json(saved, { status: body.token ? 200 : 201 });
      }
      return Response.json({ error: "missing" }, { status: 404 });
    }),
  );
}

function posts() {
  const fetchMock = vi.mocked(fetch);
  return fetchMock.mock.calls.filter((call) => call[1]?.method === "POST");
}

beforeEach(() => {
  installApi();
  window.history.pushState({}, "", "/");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("reads as an invitation", async () => {
  const user = userEvent.setup();
  render(<App />);
  expect(screen.getByRole("heading", { name: "You're invited" })).toBeInTheDocument();
  expect(screen.getAllByText(/the household/).length).toBeGreaterThan(0);
  expect(screen.getByText(/Alex is teaching a 15-minute lesson on the washer and dryer/)).toBeInTheDocument();
  for (const topic of ["Loading and sorting", "Choosing a cycle", "Cleaning the lint filter", "Keeping the washer fresh", "Quick questions"]) {
    expect(screen.getByRole("list").textContent).toContain(topic);
  }
  expect(document.body.textContent).not.toMatch(/\bfamily\b/i);
  expect(document.body.textContent).not.toMatch(/pod/i);
  expect(await screen.findByText(/Wednesday, December 9 and Thursday, December 10, 2026/)).toBeInTheDocument();
  await user.click(screen.getByRole("link", { name: "Pick a time" }));
  expect(await screen.findByRole("heading", { name: "Pick a time" })).toBeInTheDocument();
  await user.click(screen.getByRole("link", { name: "Back" }));
  expect(screen.getByRole("heading", { name: "You're invited" })).toBeInTheDocument();
});

it("asks which household member first, before the times", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("link", { name: "Pick a time" }));
  const question = await screen.findByRole("heading", { level: 1, name: "Which household member are you?" });
  const times = screen.getByRole("heading", { name: "Pick a time" });
  const jordan = screen.getByRole("radio", { name: "Jordan" });
  const slot = await screen.findByRole("button", { name: "Wednesday, December 9, 3:15 PM" });
  const phone = screen.getByLabelText(/Mobile phone/i);
  const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  expect(follows(question, jordan)).toBe(true);
  expect(follows(jordan, times)).toBe(true);
  expect(follows(times, slot)).toBe(true);
  expect(follows(slot, phone)).toBe(true);
  expect(screen.queryByText("Who's coming?")).not.toBeInTheDocument();
});

it("books one selected time and confirms it", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("link", { name: "Pick a time" }));
  const first = await screen.findByRole("button", { name: "Wednesday, December 9, 3:15 PM" });
  const submit = screen.getByRole("button", { name: "Submit" });
  expect(submit).toBeDisabled();
  expect(screen.getByRole("button", { name: "Afternoon" })).toHaveAttribute("aria-pressed", "true");
  await user.click(first);
  expect(first).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByRole("button", { name: "Evening" }));
  const evening = screen.getByRole("button", { name: "Wednesday, December 9, 5:00 PM" });
  await user.click(evening);
  expect(evening).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByRole("button", { name: "Afternoon" }));
  expect(screen.getByRole("button", { name: "Wednesday, December 9, 3:15 PM" })).toHaveAttribute("aria-pressed", "false");
  await user.click(screen.getByRole("button", { name: "Wednesday, December 9, 3:15 PM" }));
  expect(submit).toBeDisabled();
  await user.click(screen.getByRole("radio", { name: "Jordan" }));
  expect(submit).toBeEnabled();
  await user.type(screen.getByLabelText(/Mobile phone/i), "202-555-0148");
  await user.click(submit);
  expect(await screen.findByRole("heading", { name: "You're enrolled" })).toBeInTheDocument();
  expect(screen.getByText("Jordan")).toBeInTheDocument();
  expect(screen.getByText("Wed Dec 9, 3:15 PM ET")).toBeInTheDocument();
  expect(screen.getByText("Alex will confirm by text.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Add to calendar" })).toHaveAttribute("href", `/api/bookings/${token}/laundry-101.ics`);
  const body = JSON.parse(String(posts().at(-1)?.[1]?.body));
  expect(body).toMatchObject({ name: "Jordan", slotIso: "2026-12-09T15:15:00-05:00", phone: "+12025550148", website: "" });
  expect(body.token).toBeUndefined();
});

it("blocks taken, past, incomplete, and invalid entries", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("link", { name: "Pick a time" }));
  await screen.findByRole("button", { name: "Wednesday, December 9, 3:15 PM" });
  const taken = screen.getByRole("button", { name: "Wednesday, December 9, 3:30 PM, taken" });
  expect(taken).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Morning" }));
  const past = screen.getByRole("button", { name: "Wednesday, December 9, 9:00 AM, passed" });
  expect(past).toBeDisabled();
  const trap = document.getElementById("website");
  expect(trap?.closest("[hidden]")).not.toBeNull();
  expect(screen.queryByRole("textbox", { name: "Website" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Afternoon" }));
  await user.click(screen.getByRole("button", { name: "Wednesday, December 9, 3:15 PM" }));
  await user.click(screen.getByRole("radio", { name: "Someone else" }));
  expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();
  await user.type(screen.getByLabelText("Your name"), "Sam");
  expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
  await user.type(screen.getByLabelText(/Mobile phone/i), "abc");
  await user.click(screen.getByRole("button", { name: "Submit" }));
  expect(await screen.findByText(/US mobile number/)).toBeInTheDocument();
  expect(posts()).toHaveLength(0);
});

it("changes a time with the same signup", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("link", { name: "Pick a time" }));
  await user.click(await screen.findByRole("button", { name: "Wednesday, December 9, 3:15 PM" }));
  await user.click(screen.getByRole("radio", { name: "Jordan" }));
  await user.click(screen.getByRole("button", { name: "Submit" }));
  expect(await screen.findByText("Wed Dec 9, 3:15 PM ET")).toBeInTheDocument();
  await user.click(screen.getByRole("link", { name: "Change time" }));
  expect(await screen.findByRole("radio", { name: "Jordan", checked: true })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Thursday, December 10" }));
  await user.click(await screen.findByRole("button", { name: "Thursday, December 10, 10:00 AM" }));
  await user.click(screen.getByRole("button", { name: "Submit" }));
  expect(await screen.findByText("Thu Dec 10, 10:00 AM ET")).toBeInTheDocument();
  const body = JSON.parse(String(posts().at(-1)?.[1]?.body));
  expect(body).toMatchObject({ name: "Jordan", slotIso: "2026-12-10T10:00:00-05:00", token });
});

describe("returning visitors", () => {
  const remembered = (value: unknown) => window.localStorage.setItem("laundry101.me.v1", JSON.stringify(value));
  const stored = () => JSON.parse(window.localStorage.getItem("laundry101.me.v1") ?? "null");

  beforeEach(() => window.localStorage.clear());

  async function bookJordan(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole("link", { name: "Pick a time" }));
    await user.click(await screen.findByRole("button", { name: "Wednesday, December 9, 3:15 PM" }));
    await user.click(screen.getByRole("radio", { name: "Jordan" }));
    await user.type(screen.getByLabelText(/Mobile phone/i), "202-555-0148");
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByRole("heading", { name: "You're enrolled" })).toBeInTheDocument();
  }

  it("remembers a booking and welcomes the visitor back on the pitch", async () => {
    const user = userEvent.setup();
    render(<App />);
    await bookJordan(user);
    expect(stored()).toEqual({ token, name: "Jordan", phone: "+12025550148" });

    await user.click(screen.getByRole("link", { name: "Back to the invitation" }));
    expect(await screen.findByRole("heading", { name: "Welcome back, Jordan" })).toBeInTheDocument();
    expect(screen.getByText("Wed Dec 9, 3:15 PM ET")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View or manage" })).toHaveAttribute("href", `/booked/${token}`);
    expect(screen.getByRole("link", { name: "Change the time" })).toHaveAttribute("href", `/schedule?token=${token}`);
  });

  it("quietly drops a stored token that no longer exists but keeps name and phone", async () => {
    remembered({ token, name: "Riley", phone: "+12025550100" });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "You're invited" })).toBeInTheDocument();
    await vi.waitFor(() => expect(stored()).toEqual({ token: null, name: "Riley", phone: "+12025550100" }));
    expect(screen.queryByText(/Welcome back/)).not.toBeInTheDocument();
  });

  it("prefills the stored name and phone and rebooks the stored booking", async () => {
    const user = userEvent.setup();
    render(<App />);
    await bookJordan(user);
    await user.click(screen.getByRole("link", { name: "Back to the invitation" }));
    await user.click(screen.getByRole("link", { name: "Pick a time" }));

    expect(await screen.findByRole("radio", { name: "Jordan", checked: true })).toBeInTheDocument();
    expect(screen.getByLabelText(/Mobile phone/i)).toHaveValue("(202) 555-0148");
    expect(await screen.findByText(/Changing your time\. You currently have Wed Dec 9, 3:15 PM ET/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Thursday, December 10" }));
    await user.click(await screen.findByRole("button", { name: "Thursday, December 10, 10:00 AM" }));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Thu Dec 10, 10:00 AM ET")).toBeInTheDocument();
    const body = JSON.parse(String(posts().at(-1)?.[1]?.body));
    expect(body).toMatchObject({ name: "Jordan", slotIso: "2026-12-10T10:00:00-05:00", token });
    expect(posts()).toHaveLength(2);
  });

  it("fills the Someone else field for a stored name outside the household", async () => {
    remembered({ token: null, name: "Sam", phone: null });
    window.history.pushState({}, "", "/schedule");
    render(<App />);
    expect(await screen.findByRole("radio", { name: "Someone else", checked: true })).toBeInTheDocument();
    expect(screen.getByLabelText("Your name")).toHaveValue("Sam");
  });

  it("lets the visitor say it is not them, clearing the stored identity and the form", async () => {
    const user = userEvent.setup();
    remembered({ token, name: "Jordan", phone: "+12025550148" });
    window.history.pushState({}, "", "/schedule");
    render(<App />);
    expect(await screen.findByRole("radio", { name: "Jordan", checked: true })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Not Jordan?" }));
    expect(screen.getByRole("radio", { name: "Jordan", checked: false })).toBeInTheDocument();
    expect(screen.getByLabelText(/Mobile phone/i)).toHaveValue("");
    expect(stored()).toBeNull();
    expect(screen.queryByRole("button", { name: "Not Jordan?" })).not.toBeInTheDocument();
  });
});
