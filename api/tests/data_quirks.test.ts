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

describe("students and roadmaps", () => {
  test("lowercase messy names are cleaned without losing apostrophes", async () => {
    const khanna = expectOk(
      await client.call("list_students", "P011", "parent", { name: "aarav" }),
    );
    expect(khanna.students).toEqual([
      {
        student_id: "ST011",
        name: "Aarav Khanna",
        grade: 11,
        coach_id: "C02",
        status: "active",
      },
    ]);

    const dsouza = expectOk(
      await client.call("list_students", "P014", "parent"),
    );
    expect(dsouza.students[0].name).toBe("Kiara D'Souza");
  });

  test("ST015 is a real student but has no roadmap", async () => {
    const listed = expectOk(
      await client.call("list_students", "P015", "parent"),
    );
    expect(listed.students.map((s: any) => s.student_id)).toEqual(["ST015"]);

    const roadmap = await client.call("get_roadmap", "ST015", "teen", {
      student_id: "ST015",
    });
    expect(errorCode(roadmap)).toBe("not_found");
    if (!roadmap.ok) {
      expect(roadmap.error.message).toContain("ST015");
    }
  });

  test("a roadmap returns goals and ordered milestone statuses", async () => {
    const roadmap = expectOk(
      await client.call("get_roadmap", "ST001", "teen", {
        student_id: "ST001",
      }),
    );
    expect(roadmap.student_id).toBe("ST001");
    expect(roadmap.updated_at).toBe("2026-12-01");
    expect(roadmap.goals.map((g: any) => g.goal_id)).toEqual([
      "ST001-G1",
      "ST001-G2",
    ]);
    expect(
      roadmap.goals[0].milestones.map((m: any) => m.status),
    ).toEqual(["done", "done", "in_progress", "not_started"]);
  });
});

describe("progress log normalization and date ranges", () => {
  test("ST003 includes the lowercase st003 log and sorts by normalized date", async () => {
    const entries = expectOk(
      await client.call("get_progress", "P003", "parent", {
        student_id: "ST003",
      }),
    ).entries;

    expect(entries.map((e: any) => e.log_id)).toEqual([
      "L010",
      "L009",
      "L011",
      "L012",
    ]);
    expect(entries.map((e: any) => e.date)).toEqual([
      "2026-11-02",
      "2026-11-06",
      "2026-11-07",
      "2026-11-26",
    ]);
    for (const entry of entries) {
      expect(entry.student_id).toBe("ST003");
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  test("DD/MM/YYYY log dates are normalized and sorted in the right order", async () => {
    const entries = expectOk(
      await client.call("get_progress", "ST002", "teen", {
        student_id: "ST002",
      }),
    ).entries;

    expect(entries.map((e: any) => [e.log_id, e.date])).toEqual([
      ["L008", "2026-11-16"],
      ["L007", "2026-11-22"],
      ["L005", "2026-12-07"],
      ["L006", "2026-12-17"],
      ["L057", "2026-12-18"],
    ]);

    const st011 = expectOk(
      await client.call("get_progress", "P011", "parent", {
        student_id: "ST011",
      }),
    ).entries;
    expect(st011.find((e: any) => e.log_id === "L042")?.date).toBe(
      "2026-11-09",
    );

    const st006 = expectOk(
      await client.call("get_progress", "P004", "parent", {
        student_id: "ST006",
      }),
    ).entries;
    expect(st006.find((e: any) => e.log_id === "L023")?.date).toBe(
      "2026-12-07",
    );
  });

  test("from and to are inclusive and accept both date formats", async () => {
    const expectedIds = ["L045", "L046", "L047"];

    const iso = expectOk(
      await client.call("get_progress", "P012", "parent", {
        student_id: "ST012",
        from: "2026-11-06",
        to: "2026-12-10",
      }),
    ).entries;
    expect(iso.map((e: any) => e.log_id)).toEqual(expectedIds);

    // Same range written day-first: 06/11/2026 .. 10/12/2026.
    const dayFirst = expectOk(
      await client.call("get_progress", "P012", "parent", {
        student_id: "ST012",
        from: "06/11/2026",
        to: "10/12/2026",
      }),
    ).entries;
    expect(dayFirst.map((e: any) => e.log_id)).toEqual(expectedIds);
    expect(dayFirst[0].date).toBe("2026-11-06");

    const exactDay = expectOk(
      await client.call("get_progress", "P012", "parent", {
        student_id: "ST012",
        from: "2026-12-05",
        to: "2026-12-05",
      }),
    ).entries;
    expect(exactDay.map((e: any) => e.log_id)).toEqual(["L046"]);

    // Only a lower bound.
    const fromOnly = expectOk(
      await client.call("get_progress", "P012", "parent", {
        student_id: "ST012",
        from: "2026-12-10",
      }),
    ).entries;
    expect(fromOnly.map((e: any) => e.log_id)).toEqual(["L047", "L048"]);
  });

  test("empty ranges return an empty list, not a guess", async () => {
    const empty = expectOk(
      await client.call("get_progress", "P012", "parent", {
        student_id: "ST012",
        from: "2025-01-01",
        to: "2025-12-31",
      }),
    );
    expect(empty.entries).toEqual([]);

    const st015 = expectOk(
      await client.call("get_progress", "P015", "parent", {
        student_id: "ST015",
      }),
    );
    expect(st015.entries).toEqual([]);
  });

  test("bad dates and inverted ranges are rejected", async () => {
    const invalidRanges: Array<Record<string, unknown>> = [
      { student_id: "ST012", from: "2026-12-10", to: "2026-12-01" },
      { student_id: "ST012", from: "not-a-date" },
      { student_id: "ST012", to: "2026-13-01" },
      { student_id: "ST012", from: "31/02/2026" },
      { student_id: "ST012", from: "2026-02-30" },
      { student_id: "ST012", from: "" },
      { student_id: "ST012", from: "2026-1-1" },
    ];

    for (const args of invalidRanges) {
      const response = await client.call("get_progress", "P012", "parent", args);
      expect(errorCode(response)).toBe("invalid_request");
    }

    expect(
      errorCode(
        await client.call("get_progress", "P012", "parent", {}),
      ),
    ).toBe("invalid_request");
  });
});

describe("session classification against meta.now", () => {
  test("S006 is a stale 'scheduled' session in the past", async () => {
    const past = expectOk(
      await client.call("list_sessions", "ST002", "teen", {
        student_id: "ST002",
        status: "past",
      }),
    ).sessions;

    expect(past.map((s: any) => s.session_id)).toEqual([
      "S019",
      "S006",
      "S017",
      "S018",
    ]);
    const s006 = past.find((s: any) => s.session_id === "S006");
    expect(s006.status).toBe("scheduled");
    expect(s006.summary).toBe("Worked on talk structure.");

    const upcoming = expectOk(
      await client.call("list_sessions", "ST002", "teen", {
        student_id: "ST002",
        status: "upcoming",
      }),
    ).sessions;
    expect(upcoming.map((s: any) => s.session_id)).toEqual(["S020"]);
  });

  test("S007 (UTC 06:00 = 11:30 IST) is upcoming despite being already past in UTC", async () => {
    const upcoming = expectOk(
      await client.call("list_sessions", "P008", "parent", {
        student_id: "ST007",
        status: "upcoming",
      }),
    ).sessions;

    expect(upcoming.map((s: any) => s.session_id)).toEqual(["S007", "S040"]);
    expect(upcoming[0].start).toBe("2026-12-21T11:30:00+05:30");

    const past = expectOk(
      await client.call("list_sessions", "ST007", "teen", {
        student_id: "ST007",
        status: "past",
      }),
    ).sessions;
    expect(past.map((s: any) => s.session_id)).toEqual([
      "S037",
      "S038",
      "S039",
    ]);
  });

  test("S008 (UTC) is converted to IST and classified as past", async () => {
    const past = expectOk(
      await client.call("list_sessions", "ST010", "teen", {
        student_id: "ST010",
        status: "past",
      }),
    ).sessions;

    expect(past.map((s: any) => s.session_id)).toEqual([
      "S049",
      "S050",
      "S051",
      "S008",
    ]);
    const s008 = past.find((s: any) => s.session_id === "S008");
    expect(s008.start).toBe("2026-12-20T18:00:00+05:30");
    expect(s008.summary).toBe("Reviewed progress and set tasks for next week.");
  });

  test("cancelled sessions are omitted from both filtered views but shown when status is omitted", async () => {
    const all = expectOk(
      await client.call("list_sessions", "ST004", "teen", {
        student_id: "ST004",
      }),
    ).sessions;
    expect(all.map((s: any) => s.session_id)).toEqual([
      "S025",
      "S026",
      "S027",
      "S009",
      "S028",
    ]);

    const past = expectOk(
      await client.call("list_sessions", "ST004", "teen", {
        student_id: "ST004",
        status: "past",
      }),
    ).sessions;
    expect(past.map((s: any) => s.session_id)).toEqual([
      "S025",
      "S026",
      "S027",
    ]);

    const upcoming = expectOk(
      await client.call("list_sessions", "ST004", "teen", {
        student_id: "ST004",
        status: "upcoming",
      }),
    ).sessions;
    expect(upcoming.map((s: any) => s.session_id)).toEqual(["S028"]);
    expect(upcoming[0].status).toBe("scheduled");
  });

  test("a seeded scheduled session inside winter break is visible, because the break only blocks new reschedules", async () => {
    const upcoming = expectOk(
      await client.call("list_sessions", "ST015", "teen", {
        student_id: "ST015",
        status: "upcoming",
      }),
    ).sessions;
    expect(upcoming.map((s: any) => s.session_id)).toEqual(["S068"]);
    expect(upcoming[0].start).toBe("2027-01-03T18:30:00+05:30");
  });

  test("all sessions are sorted earliest first with canonical IST starts", async () => {
    const sessions = expectOk(
      await client.call("list_sessions", "P001", "parent", {
        student_id: "ST001",
      }),
    ).sessions;

    expect(sessions.map((s: any) => s.session_id)).toEqual([
      "S015",
      "S014",
      "S013",
      "S001",
      "S016",
    ]);
    const times = sessions.map((s: any) => Date.parse(s.start));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    for (const session of sessions) {
      expect(session.start).toMatch(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+05:30$/,
      );
    }
  });

  test("empty family summaries are null and present summaries are preserved", async () => {
    const st1 = expectOk(
      await client.call("list_sessions", "ST001", "teen", {
        student_id: "ST001",
      }),
    ).sessions;
    expect(st1.find((s: any) => s.session_id === "S001").summary).toBeNull();
    expect(st1.find((s: any) => s.session_id === "S013").summary).toBe(
      "Worked on the project plan and next milestones.",
    );

    // ST015 has only S068, whose raw summary is missing and internal note is present.
    const st15 = expectOk(
      await client.call("list_sessions", "P015", "parent", {
        student_id: "ST015",
      }),
    ).sessions;
    expect(st15).toHaveLength(1);
    expect(st15[0].session_id).toBe("S068");
    expect(st15[0].start).toBe("2027-01-03T18:30:00+05:30");
    expect(st15[0].summary).toBeNull();
  });

  test("duplicate session S057 is deduplicated", async () => {
    const sessions = expectOk(
      await client.call("list_sessions", "P012", "parent", {
        student_id: "ST012",
      }),
    ).sessions;
    expect(sessions.map((s: any) => s.session_id)).toEqual([
      "S058",
      "S059",
      "S057",
      "S060",
    ]);
    expect(sessions.filter((s: any) => s.session_id === "S057")).toHaveLength(
      1,
    );
  });

  test("invalid status values are rejected", async () => {
    const response = await client.call("list_sessions", "ST001", "teen", {
      student_id: "ST001",
      status: "future",
    });
    expect(errorCode(response)).toBe("invalid_request");
  });
});

describe("FAQ deduplication, search relevance and honesty", () => {
  test("outdated duplicate reschedule FAQ F002 is replaced by newer F017", async () => {
    const results = expectOk(
      await client.call("search_faqs", "ST001", "teen", {
        query: "how do I reschedule a session",
      }),
    ).results;

    expect(results[0].faq_id).toBe("F017");
    expect(results[0].answer).toContain("12 hours");
    expect(results[0].answer).toContain("3 sessions");
    expect(results.map((r: any) => r.faq_id)).not.toContain("F002");
    expect(JSON.stringify(results)).not.toContain("24 hours");
    expect(JSON.stringify(results)).not.toContain("2 sessions");
  });

  test("outdated duplicate refund FAQ F003 is replaced by newer F018", async () => {
    const results = expectOk(
      await client.call("search_faqs", "P001", "parent", {
        query: "What is the refund policy?",
      }),
    ).results;

    expect(results[0].faq_id).toBe("F018");
    expect(results[0].answer).toContain("pro-rata");
    expect(results[0].answer).toContain("14 days");
    expect(results.map((r: any) => r.faq_id)).not.toContain("F003");
    expect(JSON.stringify(results)).not.toContain("30 days");
    expect(JSON.stringify(results)).not.toContain("full refund");
  });

  test("winter break and mentor-session FAQs are found by natural questions", async () => {
    const winter = expectOk(
      await client.call("search_faqs", "ST001", "teen", {
        query: "Is there a winter break?",
      }),
    ).results;
    expect(winter[0].faq_id).toBe("F016");
    expect(winter[0].answer).toContain("30 December to 3 January");

    const session = expectOk(
      await client.call("search_faqs", "ST004", "teen", {
        query: "how long is a mentor session",
      }),
    ).results;
    expect(session[0].faq_id).toBe("F004");
    expect(session[0].answer).toContain("45 minutes");
  });

  test("unrelated or nonsense queries return an empty list instead of a nearest guess", async () => {
    for (const query of [
      "How do I learn to play the drums?",
      "zzzxcvbnm qwertyuiop",
      "!!!",
    ]) {
      const response = await client.call("search_faqs", "ST001", "teen", {
        query,
      });
      const data = expectOk(response);
      expect(data.results).toEqual([]);
    }
  });

  test("blank queries and missing queries are invalid", async () => {
    expect(
      errorCode(
        await client.call("search_faqs", "ST001", "teen", { query: "   " }),
      ),
    ).toBe("invalid_request");
    expect(
      errorCode(await client.call("search_faqs", "ST001", "teen", {})),
    ).toBe("invalid_request");
  });
});
