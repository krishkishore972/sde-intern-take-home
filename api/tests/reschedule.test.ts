import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import {
  errorCode,
  expectOk,
  startTestClient,
  type TestClient,
} from "./helpers.ts";

let client: TestClient;

beforeAll(async () => {
  client = await startTestClient();
});

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  await client.reset();
});

async function sessionStart(studentId: string, sessionId: string): Promise<string> {
  const sessions = expectOk(
    await client.call("list_sessions", studentId, "teen", {
      student_id: studentId,
    }),
  ).sessions;
  const found = sessions.find((s: any) => s.session_id === sessionId);
  if (!found) throw new Error(`Session ${sessionId} not found.`);
  return found.start;
}

describe("successful reschedules", () => {
  test("a parent can move S005 and the new time is visible in later reads", async () => {
    const response = await client.call(
      "reschedule_session",
      "P014",
      "parent",
      {
        session_id: "S005",
        new_datetime: "2026-12-28T17:30:00+05:30",
      },
    );
    const data = expectOk(response);
    expect(data.session).toEqual({
      session_id: "S005",
      student_id: "ST014",
      type: "mentor_1on1",
      mentor_name: "Nikhil Desai",
      start: "2026-12-28T17:30:00+05:30",
      duration_min: 45,
      status: "scheduled",
      summary: null,
    });

    expect(await sessionStart("ST014", "S005")).toBe(
      "2026-12-28T17:30:00+05:30",
    );

    const lines = client.logLines();
    expect(lines).toHaveLength(1);
    expect(lines[0].tool).toBe("reschedule_session");
    expect(lines[0].caller_id).toBe("P014");
    expect(lines[0].role).toBe("parent");
    expect(lines[0].result.session.session_id).toBe("S005");
    expect(lines[0].result.session.start).toBe("2026-12-28T17:30:00+05:30");
  });

  test("the teen themself and their assigned coach may also reschedule", async () => {
    const byTeen = await client.call("reschedule_session", "ST014", "teen", {
      session_id: "S005",
      new_datetime: "2026-12-28T17:30:00+05:30",
    });
    expect(expectOk(byTeen).session.start).toBe("2026-12-28T17:30:00+05:30");

    // Coach C02 is assigned to ST014; C01 is not.
    const byCoach = await client.call(
      "reschedule_session",
      "C02",
      "coach",
      {
        session_id: "S005",
        new_datetime: "2026-12-28T18:30:00+05:30",
      },
    );
    expect(expectOk(byCoach).session.start).toBe("2026-12-28T18:30:00+05:30");
  });

  test("an equivalent UTC datetime is stored in canonical IST form", async () => {
    // 2026-12-28T12:00:00Z == 2026-12-28T17:30:00+05:30.
    const response = await client.call(
      "reschedule_session",
      "ST014",
      "teen",
      {
        session_id: "S005",
        new_datetime: "2026-12-28T12:00:00Z",
      },
    );
    expect(expectOk(response).session.start).toBe(
      "2026-12-28T17:30:00+05:30",
    );
  });

  test("accepts lowercase z and fractional seconds longer than milliseconds", async () => {
    const lowerZ = await client.call("reschedule_session", "ST014", "teen", {
      session_id: "S005",
      new_datetime: "2026-12-28T12:00:00z",
    });
    expect(expectOk(lowerZ).session.start).toBe(
      "2026-12-28T17:30:00+05:30",
    );

    const micros = await client.call("reschedule_session", "ST014", "teen", {
      session_id: "S005",
      new_datetime: "2026-12-28T17:45:00.123456+05:30",
    });
    expect(expectOk(micros).session.start).toBe(
      "2026-12-28T17:45:00+05:30",
    );
  });
});

describe("malformed or ambiguous datetimes", () => {
  test("a datetime without a timezone needs clarification", async () => {
    for (const newDatetime of [
      "2026-12-28T17:30:00",
      "2026-12-28T17:30",
      "2026-12-28",
      "2026-12-28T17:30:00.123456",
    ]) {
      const response = await client.call(
        "reschedule_session",
        "P014",
        "parent",
        { session_id: "S005", new_datetime: newDatetime },
      );
      expect(errorCode(response)).toBe("needs_clarification");
    }
  });

  test("malformed or impossible datetimes are invalid requests", async () => {
    for (const newDatetime of [
      "not-a-date",
      "2026-12-28 17:30:00+05:30",
      "2026-12-28T17:30:00+0530",
      "2026-12-28T17:30:00+5:30",
      "2026-02-30T17:30:00+05:30",
      "2026-02-30T17:30:00", // invalid date even before asking for a timezone
      "2026-12-28T25:00:00+05:30",
      "2026-12-28T17:60:00+05:30",
      "28/12/2026 17:30",
    ]) {
      const response = await client.call(
        "reschedule_session",
        "P014",
        "parent",
        { session_id: "S005", new_datetime: newDatetime },
      );
      expect(errorCode(response)).toBe("invalid_request");
    }

    expect(
      errorCode(
        await client.call("reschedule_session", "P014", "parent", {
          session_id: "S005",
        }),
      ),
    ).toBe("invalid_request");
    expect(
      errorCode(
        await client.call("reschedule_session", "P014", "parent", {
          new_datetime: "2026-12-28T17:30:00+05:30",
        }),
      ),
    ).toBe("invalid_request");
  });
});

describe("eligibility of the existing session", () => {
  test("a session less than 12 hours away cannot be moved", async () => {
    // S007 is at 11:30 IST; meta.now is 10:00 IST (1.5 hours away).
    const response = await client.call(
      "reschedule_session",
      "P008",
      "parent",
      {
        session_id: "S007",
        new_datetime: "2026-12-28T17:30:00+05:30",
      },
    );
    expect(errorCode(response)).toBe("invalid_request");
    expect(await sessionStart("ST007", "S007")).toBe(
      "2026-12-21T11:30:00+05:30",
    );
  });

  test("past sessions cannot be moved even when the stored status is scheduled", async () => {
    // S006 is 2026-12-15 (past) with stale status "scheduled".
    const response = await client.call(
      "reschedule_session",
      "ST002",
      "teen",
      {
        session_id: "S006",
        new_datetime: "2026-12-28T17:30:00+05:30",
      },
    );
    expect(errorCode(response)).toBe("invalid_request");
    expect(await sessionStart("ST002", "S006")).toBe(
      "2026-12-15T17:00:00+05:30",
    );
  });

  test("cancelled and completed sessions cannot be rescheduled", async () => {
    const cancelled = await client.call(
      "reschedule_session",
      "ST004",
      "teen",
      {
        session_id: "S009", // future, but cancelled
        new_datetime: "2026-12-28T17:30:00+05:30",
      },
    );
    expect(errorCode(cancelled)).toBe("invalid_request");

    const completed = await client.call(
      "reschedule_session",
      "ST010",
      "teen",
      {
        session_id: "S008", // completed
        new_datetime: "2026-12-28T17:30:00+05:30",
      },
    );
    expect(errorCode(completed)).toBe("invalid_request");
  });

  test("the new time must be in the future, different, and at least 12 hours away", async () => {
    const invalidTimes = [
      "2026-12-20T17:30:00+05:30", // past
      "2026-12-21T10:00:00+05:30", // exactly now
      "2026-12-21T21:59:00+05:30", // 11h59m from now
      "2026-12-29T16:30:00+05:30", // same as S005's current start
    ];
    for (const newDatetime of invalidTimes) {
      const response = await client.call(
        "reschedule_session",
        "P014",
        "parent",
        { session_id: "S005", new_datetime: newDatetime },
      );
      expect(errorCode(response)).toBe("invalid_request");
    }
    expect(await sessionStart("ST014", "S005")).toBe(
      "2026-12-29T16:30:00+05:30",
    );
    expect(client.logLines()).toEqual([]);

    // Exactly 12 hours from meta.now is allowed.
    const boundary = await client.call(
      "reschedule_session",
      "P014",
      "parent",
      {
        session_id: "S005",
        new_datetime: "2026-12-21T22:00:00+05:30",
      },
    );
    expect(expectOk(boundary).session.start).toBe(
      "2026-12-21T22:00:00+05:30",
    );
  });
});

describe("winter break (30 December to 3 January IST)", () => {
  test("reschedules inside the break are refused", async () => {
    for (const newDatetime of [
      "2026-12-30T17:00:00+05:30",
      "2026-12-30T00:00:00+05:30",
      "2027-01-02T17:00:00+05:30",
      "2027-01-03T18:30:00+05:30",
      // 2026-12-29T18:30Z is 2026-12-30T00:00:00+05:30 in IST.
      "2026-12-29T18:30:00Z",
      // 2027-01-02T20:00Z is 2027-01-03T01:30:00+05:30 in IST.
      "2027-01-02T20:00:00Z",
    ]) {
      const response = await client.call(
        "reschedule_session",
        "ST014",
        "teen",
        { session_id: "S005", new_datetime: newDatetime },
      );
      expect(errorCode(response)).toBe("invalid_request");
    }
    expect(await sessionStart("ST014", "S005")).toBe(
      "2026-12-29T16:30:00+05:30",
    );
    expect(client.logLines()).toEqual([]);
  });

  test("the IST edges just outside the break are allowed", async () => {
    const dec29 = await client.call("reschedule_session", "ST014", "teen", {
      session_id: "S005",
      new_datetime: "2026-12-29T23:59:00+05:30",
    });
    expect(expectOk(dec29).session.start).toBe(
      "2026-12-29T23:59:00+05:30",
    );

    const jan4 = await client.call("reschedule_session", "ST014", "teen", {
      session_id: "S005",
      new_datetime: "2027-01-04T00:00:00+05:30",
    });
    expect(expectOk(jan4).session.start).toBe("2027-01-04T00:00:00+05:30");
  });
});

describe("clash detection against other scheduled sessions", () => {
  test("a student clash with another mentor's session is refused, but an adjacent slot is allowed", async () => {
    // S067 is ST014's session at 2026-12-26T18:00:00+05:30 for 45 minutes, with a different mentor.
    const clash = await client.call(
      "reschedule_session",
      "P014",
      "parent",
      {
        session_id: "S005",
        new_datetime: "2026-12-26T18:15:00+05:30",
      },
    );
    expect(errorCode(clash)).toBe("invalid_request");

    // 17:15-18:00 touches S067 at 18:00 but does not overlap.
    const adjacent = await client.call(
      "reschedule_session",
      "P014",
      "parent",
      {
        session_id: "S005",
        new_datetime: "2026-12-26T17:15:00+05:30",
      },
    );
    expect(expectOk(adjacent).session.start).toBe(
      "2026-12-26T17:15:00+05:30",
    );
  });

  test("a mentor clash with a different student's session is refused", async () => {
    // S040 belongs to ST007 and starts 2026-12-29T18:00:00+05:30 with mentor M05 (Nikhil Desai).
    // S005 uses the same mentor M05, so 17:45-18:30 overlaps even for another student.
    const clash = await client.call(
      "reschedule_session",
      "P014",
      "parent",
      {
        session_id: "S005",
        new_datetime: "2026-12-29T17:45:00+05:30",
      },
    );
    expect(errorCode(clash)).toBe("invalid_request");

    // 18:45-19:30 begins exactly when S040 ends.
    const adjacent = await client.call(
      "reschedule_session",
      "P014",
      "parent",
      {
        session_id: "S005",
        new_datetime: "2026-12-29T18:45:00+05:30",
      },
    );
    expect(expectOk(adjacent).session.start).toBe(
      "2026-12-29T18:45:00+05:30",
    );
  });

  test("cancelled sessions do not block a slot", async () => {
    // S009 (ST004, M05) is cancelled at 2026-12-23T18:00:00+05:30.
    const response = await client.call(
      "reschedule_session",
      "P014",
      "parent",
      {
        session_id: "S005",
        new_datetime: "2026-12-23T18:00:00+05:30",
      },
    );
    expect(expectOk(response).session.start).toBe(
      "2026-12-23T18:00:00+05:30",
    );
  });
});

describe("three reschedules per student per IST month", () => {
  test("the fourth reschedule in the month is refused for that student only", async () => {
    const first = await client.call("reschedule_session", "ST014", "teen", {
      session_id: "S005",
      new_datetime: "2026-12-28T17:00:00+05:30",
    });
    expect(expectOk(first).session.start).toBe("2026-12-28T17:00:00+05:30");

    const second = await client.call("reschedule_session", "ST014", "teen", {
      session_id: "S005",
      new_datetime: "2026-12-28T18:00:00+05:30",
    });
    expect(expectOk(second).session.start).toBe("2026-12-28T18:00:00+05:30");

    const third = await client.call("reschedule_session", "ST014", "teen", {
      session_id: "S005",
      new_datetime: "2026-12-28T19:00:00+05:30",
    });
    expect(expectOk(third).session.start).toBe("2026-12-28T19:00:00+05:30");

    const fourth = await client.call("reschedule_session", "ST014", "teen", {
      session_id: "S005",
      new_datetime: "2026-12-28T20:00:00+05:30",
    });
    expect(errorCode(fourth)).toBe("invalid_request");
    expect(await sessionStart("ST014", "S005")).toBe(
      "2026-12-28T19:00:00+05:30",
    );

    // The limit is per student, so ST001 can still move their own session.
    const otherStudent = await client.call(
      "reschedule_session",
      "ST001",
      "teen",
      {
        session_id: "S001",
        new_datetime: "2026-12-28T17:00:00+05:30",
      },
    );
    expect(expectOk(otherStudent).session.start).toBe(
      "2026-12-28T17:00:00+05:30",
    );

    // Only the four successful reschedules are logged; the refused one is not.
    expect(client.logLines()).toHaveLength(4);
  });
});
