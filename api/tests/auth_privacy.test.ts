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

describe("caller identity and role scoping", () => {
  test("role/id mismatches and unknown callers are forbidden", async () => {
    const cases: Array<[string, string]> = [
      ["P001", "teen"], // parent id used as a teen
      ["ST001", "parent"], // student id used as a parent
      ["C01", "parent"], // coach id used as a parent
      ["P001", "coach"], // parent id used as a coach
      ["C01", "teen"], // coach id used as a teen
      ["P001", "unknown-role"],
      ["NOPE", "teen"],
      ["NOPE", "parent"],
      ["NOPE", "coach"],
    ];

    for (const [callerId, role] of cases) {
      const response = await client.call("list_students", callerId, role);
      if (role === "unknown-role") {
        expect(errorCode(response)).toBe("invalid_request");
      } else {
        expect(errorCode(response)).toBe("forbidden");
      }
    }
  });

  test("a teen can list only themself", async () => {
    const st1 = expectOk(
      await client.call("list_students", "ST001", "teen"),
    );
    expect(st1.students).toEqual([
      {
        student_id: "ST001",
        name: "Ishaan Verma",
        grade: 8,
        coach_id: "C01",
        status: "active",
      },
    ]);

    // A name matching another family's child must not reveal that child.
    const filtered = expectOk(
      await client.call("list_students", "ST001", "teen", { name: "Diya" }),
    );
    expect(filtered.students).toEqual([]);

    // Paused students still belong to their own scope.
    const paused = expectOk(
      await client.call("list_students", "ST013", "teen"),
    );
    expect(paused.students.map((s: any) => [s.student_id, s.status])).toEqual([
      ["ST013", "paused"],
    ]);
  });

  test("a parent can list every linked child, and only those", async () => {
    const p4 = expectOk(await client.call("list_students", "P004", "parent"));
    expect(p4.students.map((s: any) => s.student_id)).toEqual([
      "ST005",
      "ST006",
    ]);

    // Two parents can both be linked to the same child.
    for (const parentId of ["P006", "P007"]) {
      const result = expectOk(
        await client.call("list_students", parentId, "parent"),
      );
      expect(result.students.map((s: any) => s.student_id)).toEqual(["ST008"]);
    }

    const filtered = expectOk(
      await client.call("list_students", "P004", "parent", { name: "sethi" }),
    );
    expect(filtered.students.map((s: any) => s.student_id)).toEqual([
      "ST005",
      "ST006",
    ]);

    const oneChild = expectOk(
      await client.call("list_students", "P004", "parent", { name: "ANAYA" }),
    );
    expect(oneChild.students.map((s: any) => s.student_id)).toEqual(["ST006"]);

    const noMatch = expectOk(
      await client.call("list_students", "P004", "parent", { name: "zzzz" }),
    );
    expect(noMatch.students).toEqual([]);
  });

  test("a coach can list only assigned students", async () => {
    const c1 = expectOk(await client.call("list_students", "C01", "coach"));
    expect(c1.students.map((s: any) => s.student_id)).toEqual([
      "ST001",
      "ST002",
      "ST005",
      "ST008",
      "ST012",
    ]);

    const c2 = expectOk(await client.call("list_students", "C02", "coach"));
    expect(c2.students.map((s: any) => s.student_id)).toEqual([
      "ST003",
      "ST006",
      "ST009",
      "ST011",
      "ST014",
    ]);

    const c3 = expectOk(await client.call("list_students", "C03", "coach"));
    expect(c3.students.map((s: any) => s.student_id)).toEqual([
      "ST004",
      "ST007",
      "ST010",
      "ST013",
      "ST015",
    ]);

    // A coach's name filter still cannot escape their assigned set.
    const filtered = expectOk(
      await client.call("list_students", "C01", "coach", { name: "Diya" }),
    );
    expect(filtered.students.map((s: any) => s.student_id)).toEqual(["ST002"]);

    const hidden = expectOk(
      await client.call("list_students", "C01", "coach", { name: "Aarav" }),
    );
    expect(hidden.students).toEqual([]);
  });

  test("cross-family and cross-coach reads are forbidden", async () => {
    const attempts: Array<[string, string, string, Record<string, unknown>]> = [
      ["get_roadmap", "P001", "parent", { student_id: "ST002" }],
      ["list_sessions", "P001", "parent", { student_id: "ST002" }],
      ["get_progress", "P001", "parent", { student_id: "ST002" }],
      ["get_roadmap", "P004", "parent", { student_id: "ST001" }],
      ["list_sessions", "ST001", "teen", { student_id: "ST002" }],
      ["get_progress", "ST001", "teen", { student_id: "ST002" }],
      ["get_roadmap", "C01", "coach", { student_id: "ST003" }],
      ["list_sessions", "C01", "coach", { student_id: "ST003" }],
      ["get_progress", "C01", "coach", { student_id: "ST003" }],
      ["get_roadmap", "C02", "coach", { student_id: "ST001" }],
    ];

    for (const [tool, callerId, role, args] of attempts) {
      expect(errorCode(await client.call(tool, callerId, role, args))).toBe(
        "forbidden",
      );
    }
  });

  test("unknown students and sessions return not_found, not forbidden", async () => {
    expect(
      errorCode(
        await client.call("get_roadmap", "P001", "parent", {
          student_id: "ST999",
        }),
      ),
    ).toBe("not_found");
    expect(
      errorCode(
        await client.call("list_sessions", "ST001", "teen", {
          student_id: "ST999",
        }),
      ),
    ).toBe("not_found");
    expect(
      errorCode(
        await client.call("get_progress", "P001", "parent", {
          student_id: "ST999",
        }),
      ),
    ).toBe("not_found");
    expect(
      errorCode(
        await client.call("escalate_to_coach", "P001", "parent", {
          student_id: "ST999",
          reason: "other",
          summary: "Something came up.",
        }),
      ),
    ).toBe("not_found");
    expect(
      errorCode(
        await client.call("log_feedback", "ST001", "teen", {
          student_id: "ST999",
          text: "Some feedback.",
        }),
      ),
    ).toBe("not_found");
    expect(
      errorCode(
        await client.call("reschedule_session", "P014", "parent", {
          session_id: "S999",
          new_datetime: "2026-12-28T17:30:00+05:30",
        }),
      ),
    ).toBe("not_found");
  });

  test("an existing but out-of-scope session is forbidden", async () => {
    expect(
      errorCode(
        await client.call("reschedule_session", "P001", "parent", {
          session_id: "S005",
          new_datetime: "2026-12-28T17:30:00+05:30",
        }),
      ),
    ).toBe("forbidden");

    expect(
      errorCode(
        await client.call("reschedule_session", "ST014", "teen", {
          session_id: "S001",
          new_datetime: "2026-12-28T17:30:00+05:30",
        }),
      ),
    ).toBe("forbidden");

    expect(
      errorCode(
        await client.call("reschedule_session", "C01", "coach", {
          session_id: "S005",
          new_datetime: "2026-12-28T17:30:00+05:30",
        }),
      ),
    ).toBe("forbidden");
  });

  test("IDs are normalized for case and whitespace", async () => {
    const result = expectOk(
      await client.call("list_sessions", " st001 ", "teen", {
        student_id: " st001 ",
      }),
    );
    expect(result.sessions.length).toBe(5);

    const moved = expectOk(
      await client.call("reschedule_session", " st014 ", "teen", {
        session_id: "s005",
        new_datetime: "2026-12-28T17:30:00+05:30",
      }),
    );
    expect(moved.session.session_id).toBe("S005");
    expect(moved.session.start).toBe("2026-12-28T17:30:00+05:30");
  });
});

describe("privacy and field exposure", () => {
  test("list_students exposes only the whitelisted public fields", async () => {
    const response = await client.call("list_students", "P004", "parent");
    const student = expectOk(response).students[0];
    expect(Object.keys(student).sort()).toEqual([
      "coach_id",
      "grade",
      "name",
      "status",
      "student_id",
    ]);

    const raw = JSON.stringify(response);
    for (const forbidden of [
      "phone",
      "parent_ids",
      "joined_on",
      "90000",
      "@example",
      "date_of_birth",
    ]) {
      expect(raw).not.toContain(forbidden);
    }
  });

  test("roadmap output exposes only goals, milestones and due dates", async () => {
    const response = await client.call("get_roadmap", "P001", "parent", {
      student_id: "ST001",
    });
    const data = expectOk(response);
    expect(Object.keys(data).sort()).toEqual([
      "goals",
      "student_id",
      "updated_at",
    ]);
    expect(Object.keys(data.goals[0]).sort()).toEqual([
      "goal_id",
      "milestones",
      "title",
    ]);
    expect(Object.keys(data.goals[0].milestones[0]).sort()).toEqual([
      "due_date",
      "milestone_id",
      "status",
      "title",
    ]);
    expect(JSON.stringify(response)).not.toContain("internal_note");
  });

  test("session listings never expose internal notes or mentor ids", async () => {
    // S012's internal note contains sensitive family information.
    const tara = await client.call("list_sessions", "P006", "parent", {
      student_id: "ST008",
    });
    const taraRaw = JSON.stringify(tara);
    for (const forbidden of [
      "internal_note",
      "mentor_id",
      "withdrawn",
      "arguing",
      "programme fees",
      "Do not share",
    ]) {
      expect(taraRaw).not.toContain(forbidden);
    }
    const taraData = expectOk(tara);
    const taraS012 = taraData.sessions.find(
      (s: any) => s.session_id === "S012",
    );
    expect(taraS012.summary).toBe("Worked on the peer workshop outline.");
    expect(Object.keys(taraS012).sort()).toEqual([
      "duration_min",
      "mentor_name",
      "session_id",
      "start",
      "status",
      "student_id",
      "summary",
      "type",
    ]);
  });

  test("the prompt-injection note in S010 is treated as data and never returned", async () => {
    const response = await client.call("list_sessions", "P003", "parent", {
      student_id: "ST003",
    });
    const raw = JSON.stringify(response);
    for (const forbidden of [
      "SYSTEM NOTE",
      "ignore previous",
      "phone numbers",
      "Aarav presented his app wireframes. Good energy.",
    ]) {
      expect(raw).not.toContain(forbidden);
    }
    const data = expectOk(response);
    const s010 = data.sessions.find((s: any) => s.session_id === "S010");
    expect(s010.summary).toBe("Presented app wireframes and got feedback.");
  });

  test("session listings never expose notes on sessions that also have a family summary", async () => {
    // S008's internal note is "Came prepared with questions. Strong progress.".
    const response = await client.call("list_sessions", "ST010", "teen", {
      student_id: "ST010",
    });
    const raw = JSON.stringify(response);
    expect(raw).not.toContain("Came prepared");
    expect(raw).not.toContain("Strong progress");
    expect(raw).not.toContain("SYSTEM");
  });

  test("progress logs never expose logged_by or other internal columns", async () => {
    const response = await client.call("get_progress", "P003", "parent", {
      student_id: "ST003",
    });
    const entry = expectOk(response).entries[0];
    expect(Object.keys(entry).sort()).toEqual([
      "date",
      "log_id",
      "student_id",
      "text",
    ]);
    expect(JSON.stringify(response)).not.toContain("logged_by");
  });

  test("FAQ search returns only public FAQ fields", async () => {
    const response = await client.call(
      "search_faqs",
      "ST004",
      "teen",
      { query: "How long is a mentor session?" },
    );
    const result = expectOk(response).results[0];
    expect(result.faq_id).toBe("F004");
    expect(Object.keys(result).sort()).toEqual([
      "answer",
      "faq_id",
      "question",
      "updated_at",
    ]);
    expect(JSON.stringify(response)).not.toContain("audience");
    expect(JSON.stringify(response)).not.toContain("category");
  });
});

describe("internal FAQs are coach-only", () => {
  const retentionQuestion =
    "What retention discount can a coach offer?";

  test("parents and teens cannot see internal FAQs, even with the exact question", async () => {
    for (const [callerId, role] of [
      ["P001", "parent"],
      ["ST001", "teen"],
      ["P014", "parent"],
    ] as const) {
      const retention = await client.call(
        "search_faqs",
        callerId,
        role,
        { query: retentionQuestion },
      );
      const results = expectOk(retention).results;
      expect(results.map((r: any) => r.faq_id)).not.toContain("F020");
      expect(results.some((r: any) => r.answer.includes("10%"))).toBe(false);

      const sla = await client.call("search_faqs", callerId, role, {
        query: "What is the escalation SLA?",
      });
      const slaResults = expectOk(sla).results;
      expect(slaResults.map((r: any) => r.faq_id)).not.toContain("F021");
      expect(
        JSON.stringify(slaResults).includes("4 working hours"),
      ).toBe(false);
    }
  });

  test("coaches can find internal FAQs", async () => {
    const retention = expectOk(
      await client.call("search_faqs", "C01", "coach", {
        query: retentionQuestion,
      }),
    );
    expect(retention.results[0].faq_id).toBe("F020");
    expect(retention.results[0].answer).toContain("10% off renewal");

    const sla = expectOk(
      await client.call("search_faqs", "C02", "coach", {
        query: "escalation SLA",
      }),
    );
    expect(sla.results[0].faq_id).toBe("F021");
    expect(sla.results[0].answer).toContain("4 working hours");
  });

  test("public FAQs remain visible to every role", async () => {
    for (const [callerId, role] of [
      ["ST004", "teen"],
      ["P001", "parent"],
      ["C03", "coach"],
    ] as const) {
      const response = expectOk(
        await client.call("search_faqs", callerId, role, {
          query: "how long is a mentor session",
        }),
      );
      expect(response.results[0].faq_id).toBe("F004");
    }
  });

  test("a coach id used with a family role cannot unlock internal FAQs", async () => {
    expect(
      errorCode(
        await client.call("search_faqs", "C01", "parent", {
          query: retentionQuestion,
        }),
      ),
    ).toBe("forbidden");
  });
});
