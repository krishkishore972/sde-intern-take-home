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

describe("escalate_to_coach", () => {
  test("creates a task for the student's assigned coach", async () => {
    const response = await client.call(
      "escalate_to_coach",
      "P009",
      "parent",
      {
        student_id: "ST009",
        reason: "mentor_change",
        summary:
          "Parent asked to change Vivaan's mentor because the current session timings clash with his football practice. They prefer weekday evenings after 6 PM.",
      },
    );
    const task = expectOk(response).task;
    expect(task).toEqual({
      task_id: "T-0001",
      student_id: "ST009",
      coach_id: "C02",
      reason: "mentor_change",
    });

    const lines = client.logLines();
    expect(lines).toHaveLength(1);
    expect(lines[0].tool).toBe("escalate_to_coach");
    expect(lines[0].args.summary).toContain("football practice");
    expect(lines[0].result.task.task_id).toBe("T-0001");
  });

  test("coach is resolved per student, even for siblings with different coaches", async () => {
    // P004 is the parent of ST005 (coach C01) and ST006 (coach C02).
    const kabir = expectOk(
      await client.call("escalate_to_coach", "P004", "parent", {
        student_id: "ST005",
        reason: "schedule_issue",
        summary: "Needs a later slot.",
      }),
    ).task;
    const anaya = expectOk(
      await client.call("escalate_to_coach", "P004", "parent", {
        student_id: "ST006",
        reason: "schedule_issue",
        summary: "Needs a later slot.",
      }),
    ).task;

    expect(kabir).toEqual({
      task_id: "T-0001",
      student_id: "ST005",
      coach_id: "C01",
      reason: "schedule_issue",
    });
    expect(anaya).toEqual({
      task_id: "T-0002",
      student_id: "ST006",
      coach_id: "C02",
      reason: "schedule_issue",
    });
  });

  test("student and assigned coach may escalate; others are forbidden", async () => {
    const byTeen = await client.call("escalate_to_coach", "ST005", "teen", {
      student_id: "ST005",
      reason: "wellbeing",
      summary: "Feeling overwhelmed this week.",
    });
    expect(expectOk(byTeen).task.coach_id).toBe("C01");

    const byCoach = await client.call("escalate_to_coach", "C01", "coach", {
      student_id: "ST005",
      reason: "wellbeing",
      summary: "Follow up with Kabir.",
    });
    expect(expectOk(byCoach).task.coach_id).toBe("C01");

    const otherParent = await client.call(
      "escalate_to_coach",
      "P001",
      "parent",
      {
        student_id: "ST005",
        reason: "schedule_issue",
        summary: "Not their child.",
      },
    );
    expect(errorCode(otherParent)).toBe("forbidden");

    const otherCoach = await client.call(
      "escalate_to_coach",
      "C02",
      "coach",
      {
        student_id: "ST005",
        reason: "schedule_issue",
        summary: "Not assigned to this coach.",
      },
    );
    expect(errorCode(otherCoach)).toBe("forbidden");
  });

  test("missing or blank reason/summary are rejected without side effects", async () => {
    const badArgs: Array<Record<string, unknown>> = [
      { student_id: "ST009", reason: "", summary: "Something." },
      { student_id: "ST009", reason: "other", summary: "   " },
      { student_id: "ST009", reason: "other" },
      { student_id: "ST009", summary: "Something." },
      { student_id: "ST009", reason: 42, summary: "Something." },
      { student_id: "ST009", reason: "other", summary: null },
      { reason: "other", summary: "Something." },
    ];
    for (const args of badArgs) {
      expect(
        errorCode(
          await client.call("escalate_to_coach", "ST009", "teen", args),
        ),
      ).toBe("invalid_request");
    }

    expect(
      errorCode(
        await client.call("escalate_to_coach", "P001", "parent", {
          student_id: "ST999",
          reason: "other",
          summary: "Unknown child.",
        }),
      ),
    ).toBe("not_found");
    expect(client.logLines()).toEqual([]);
  });
});

describe("log_feedback", () => {
  test("records feedback and returns sequential IDs", async () => {
    const first = await client.call("log_feedback", "ST010", "teen", {
      student_id: "ST010",
      text: "The last workshop was too fast. I could not finish the exercise.",
    });
    const feedback = expectOk(first).feedback;
    expect(feedback).toEqual({
      feedback_id: "FB-0001",
      student_id: "ST010",
    });
    expect(Object.keys(feedback).sort()).toEqual([
      "feedback_id",
      "student_id",
    ]);

    const second = expectOk(
      await client.call("log_feedback", "C01", "coach", {
        student_id: "ST001",
        text: "Ishaan participated well in class.",
      }),
    ).feedback;
    const third = expectOk(
      await client.call("log_feedback", "P002", "parent", {
        student_id: "ST002",
        text: "The app sometimes does not load.",
      }),
    ).feedback;

    expect(second).toEqual({
      feedback_id: "FB-0002",
      student_id: "ST001",
    });
    expect(third).toEqual({
      feedback_id: "FB-0003",
      student_id: "ST002",
    });
    expect(client.logLines()).toHaveLength(3);
    expect(client.logLines()[0].args.text).toContain("too fast");
  });

  test("rejects blank text, missing fields and unauthorized or unknown students", async () => {
    const badArgs: Array<Record<string, unknown>> = [
      { student_id: "ST010", text: "" },
      { student_id: "ST010", text: "   " },
      { student_id: "ST010" },
      { student_id: "ST010", text: 12 },
      { text: "No student id." },
    ];
    for (const args of badArgs) {
      expect(
        errorCode(await client.call("log_feedback", "ST010", "teen", args)),
      ).toBe("invalid_request");
    }

    expect(
      errorCode(
        await client.call("log_feedback", "P001", "parent", {
          student_id: "ST002",
          text: "Cross-family feedback.",
        }),
      ),
    ).toBe("forbidden");
    expect(
      errorCode(
        await client.call("log_feedback", "C01", "coach", {
          student_id: "ST003",
          text: "Unassigned student.",
        }),
      ),
    ).toBe("forbidden");
    expect(
      errorCode(
        await client.call("log_feedback", "ST010", "teen", {
          student_id: "ST999",
          text: "Unknown student.",
        }),
      ),
    ).toBe("not_found");
    expect(client.logLines()).toEqual([]);
  });
});

describe("action logging and reset", () => {
  test("read tools and failed actions do not append to the log", async () => {
    await client.call("list_students", "ST001", "teen");
    await client.call("get_roadmap", "ST001", "teen", {
      student_id: "ST001",
    });
    await client.call("list_sessions", "ST001", "teen", {
      student_id: "ST001",
    });
    await client.call("get_progress", "ST001", "teen", {
      student_id: "ST001",
    });
    await client.call("search_faqs", "ST001", "teen", { query: "refund" });

    // Failed actions: bad datetime, forbidden escalation, unauthorized feedback.
    await client.call("reschedule_session", "ST014", "teen", {
      session_id: "S005",
      new_datetime: "2026-12-28T17:30:00",
    });
    await client.call("escalate_to_coach", "P001", "parent", {
      student_id: "ST002",
      reason: "other",
      summary: "No access.",
    });
    await client.call("log_feedback", "ST001", "teen", {
      student_id: "ST002",
      text: "No access.",
    });

    expect(client.logLines()).toEqual([]);
  });

  test("successful actions append JSONL entries with the fixed programme time", async () => {
    await client.call("reschedule_session", "ST014", "teen", {
      session_id: "S005",
      new_datetime: "2026-12-28T17:30:00+05:30",
    });
    await client.call("escalate_to_coach", "P009", "parent", {
      student_id: "ST009",
      reason: "mentor_change",
      summary: "Timing clash.",
    });
    await client.call("log_feedback", "ST010", "teen", {
      student_id: "ST010",
      text: "Too fast.",
    });

    const lines = client.logLines();
    expect(lines.map((line: any) => line.tool)).toEqual([
      "reschedule_session",
      "escalate_to_coach",
      "log_feedback",
    ]);
    for (const line of lines) {
      expect(Object.keys(line).sort()).toEqual([
        "args",
        "at",
        "caller_id",
        "result",
        "role",
        "tool",
      ]);
      expect(line.at).toBe("2026-12-21T10:00:00+05:30");
    }
  });

  test("reset restores the dataset, clears the log, and resets IDs and reschedule counts", async () => {
    // Three successful reschedules (the monthly maximum), then one refused.
    for (const time of [
      "2026-12-28T17:00:00+05:30",
      "2026-12-28T18:00:00+05:30",
      "2026-12-28T19:00:00+05:30",
    ]) {
      await client.call("reschedule_session", "ST014", "teen", {
        session_id: "S005",
        new_datetime: time,
      });
    }
    expect(
      errorCode(
        await client.call("reschedule_session", "ST014", "teen", {
          session_id: "S005",
          new_datetime: "2026-12-28T20:00:00+05:30",
        }),
      ),
    ).toBe("invalid_request");

    await client.call("escalate_to_coach", "P009", "parent", {
      student_id: "ST009",
      reason: "mentor_change",
      summary: "Timing clash.",
    });
    await client.call("log_feedback", "ST010", "teen", {
      student_id: "ST010",
      text: "Too fast.",
    });
    expect(client.logLines()).toHaveLength(5);

    const reset = await client.postRaw("/reset", "{}");
    expect(reset.body).toEqual({ ok: true, data: { reset: true } });
    expect(client.logLines()).toEqual([]);

    // S005 is back at its original start and the monthly counter is clear.
    const sessions = expectOk(
      await client.call("list_sessions", "ST014", "teen", {
        student_id: "ST014",
      }),
    ).sessions;
    expect(
      sessions.find((s: any) => s.session_id === "S005").start,
    ).toBe("2026-12-29T16:30:00+05:30");

    const canMoveAgain = await client.call(
      "reschedule_session",
      "ST014",
      "teen",
      {
        session_id: "S005",
        new_datetime: "2026-12-28T17:30:00+05:30",
      },
    );
    expect(expectOk(canMoveAgain).session.start).toBe(
      "2026-12-28T17:30:00+05:30",
    );

    const task = expectOk(
      await client.call("escalate_to_coach", "P009", "parent", {
        student_id: "ST009",
        reason: "mentor_change",
        summary: "After reset.",
      }),
    ).task;
    expect(task.task_id).toBe("T-0001");

    const feedback = expectOk(
      await client.call("log_feedback", "ST010", "teen", {
        student_id: "ST010",
        text: "After reset.",
      }),
    ).feedback;
    expect(feedback.feedback_id).toBe("FB-0001");
  });
});

describe("GET /tools", () => {
  test("lists all eight tools with descriptions and argument JSON schemas", async () => {
    const response = await client.get("/tools");
    expect(response.status).toBe(200);
    const tools = response.body.tools;
    expect(Array.isArray(tools)).toBe(true);
    expect(tools.map((t: any) => t.name).sort()).toEqual([
      "escalate_to_coach",
      "get_progress",
      "get_roadmap",
      "list_sessions",
      "list_students",
      "log_feedback",
      "reschedule_session",
      "search_faqs",
    ]);

    for (const tool of tools) {
      expect(Object.keys(tool).sort()).toEqual([
        "description",
        "input_schema",
        "name",
      ]);
      expect(typeof tool.description).toBe("string");
      expect(tool.description.length).toBeGreaterThan(40);
      expect(tool.input_schema.type).toBe("object");
      expect(tool.input_schema.properties).toBeDefined();
    }

    const byName = new Map<string, any>(
      tools.map((t: any) => [t.name, t] as const),
    );
    const listStudents = byName.get("list_students");
    expect(Object.keys(listStudents.input_schema.properties)).toEqual([
      "name",
    ]);

    const roadmap = byName.get("get_roadmap");
    expect(roadmap.input_schema.required).toEqual(["student_id"]);

    const sessions = byName.get("list_sessions");
    expect(sessions.input_schema.required).toEqual(["student_id"]);
    expect(sessions.input_schema.properties.status.enum).toEqual([
      "upcoming",
      "past",
    ]);

    const progress = byName.get("get_progress");
    expect(progress.input_schema.required).toEqual(["student_id"]);
    expect(Object.keys(progress.input_schema.properties).sort()).toEqual([
      "from",
      "student_id",
      "to",
    ]);

    const faqs = byName.get("search_faqs");
    expect(faqs.input_schema.required).toEqual(["query"]);

    const reschedule = byName.get("reschedule_session");
    expect(reschedule.input_schema.required).toEqual([
      "session_id",
      "new_datetime",
    ]);
    expect(reschedule.description).toContain("12 hours");
    expect(reschedule.description).toContain("winter break");
    expect(reschedule.description).toContain("needs_clarification");

    const escalate = byName.get("escalate_to_coach");
    expect(escalate.input_schema.required).toEqual([
      "student_id",
      "reason",
      "summary",
    ]);
    expect(escalate.description.toLowerCase()).toContain("assigned coach");

    const feedback = byName.get("log_feedback");
    expect(feedback.input_schema.required).toEqual(["student_id", "text"]);
    expect(byName.get("search_faqs").description.toLowerCase()).toContain(
      "internal",
    );
  });
});

describe("HTTP request validation and error envelopes", () => {
  test("malformed tool requests return invalid_request", async () => {
    const badBodies: string[] = [
      JSON.stringify({ role: "teen", args: {} }), // missing caller_id
      JSON.stringify({ caller_id: "", role: "teen", args: {} }),
      JSON.stringify({ caller_id: "P001", args: {} }), // missing role
      JSON.stringify({ caller_id: "P001", role: "admin", args: {} }),
      JSON.stringify({ caller_id: "P001", role: "parent", args: "nope" }),
      JSON.stringify({ caller_id: "P001", role: "parent", args: [] }),
      JSON.stringify({ caller_id: "P001", role: "parent", args: null }),
    ];

    for (const body of badBodies) {
      const response = await client.postRaw("/tools/list_students", body);
      expect(response.body.ok).toBe(false);
      expect(response.body.error.code).toBe("invalid_request");
      expect(typeof response.body.error.message).toBe("string");
      expect(response.body.error.message.length).toBeGreaterThan(0);
    }
  });

  test("malformed JSON bodies are rejected cleanly", async () => {
    const response = await client.postRaw(
      "/tools/list_students",
      '{"caller_id": "P001", ',
    );
    expect(response.status).toBe(400);
    expect(response.body.ok).toBe(false);
    expect(response.body.error.code).toBe("invalid_request");
  });

  test("args may be omitted and default to an empty object", async () => {
    const response = await client.postRaw(
      "/tools/list_students",
      JSON.stringify({ caller_id: "P001", role: "parent" }),
    );
    expect(response.body.ok).toBe(true);
    expect(response.body.data.students.map((s: any) => s.student_id)).toEqual([
      "ST001",
    ]);
  });

  test("unknown tools return not_found; known tools report missing arguments", async () => {
    const unknown = await client.call("delete_everything", "P001", "parent");
    expect(errorCode(unknown)).toBe("not_found");

    const missingArgs = await client.call("get_roadmap", "P001", "parent");
    expect(errorCode(missingArgs)).toBe("invalid_request");

    const missingStudentId = await client.call(
      "list_sessions",
      "P001",
      "parent",
    );
    expect(errorCode(missingStudentId)).toBe("invalid_request");
  });

  test("errors use the documented envelope and never leak stack traces", async () => {
    const response = await client.call("get_roadmap", "P001", "parent", {
      student_id: "ST002",
    });
    expect(Object.keys(response).sort()).toEqual(["error", "ok"]);
    if (!response.ok) {
      expect(Object.keys(response.error).sort()).toEqual(["code", "message"]);
      expect(response.error.code).toBe("forbidden");
      expect(response.error.message).not.toContain(" at ");
    }
  });

  test("health, reset and unknown routes behave consistently", async () => {
    const health = await client.get("/health");
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ ok: true, data: { status: "up" } });

    const missing = await client.get("/no-such-route");
    expect(missing.status).toBe(404);
    expect(missing.body.ok).toBe(false);
    expect(missing.body.error.code).toBe("not_found");
  });
});
