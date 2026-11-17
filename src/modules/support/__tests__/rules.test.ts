import { describe, it, expect } from "vitest";
import { allowedNextStatuses, canReply, validateTicketForm, validateAttachment, slaState, SUPPORT_LIMITS } from "../rules";

describe("support rules", () => {
  it("closed tickets can only be reopened to in_progress", () => {
    expect(allowedNextStatuses("closed")).toEqual(["in_progress"]);
  });
  it("in_progress cannot jump straight to closed", () => {
    expect(allowedNextStatuses("in_progress")).not.toContain("closed");
  });
  it("closed or archived tickets cannot receive replies", () => {
    expect(canReply("closed")).toBe(false);
    expect(canReply("open", "2026-11-18T00:00:00Z")).toBe(false);
    expect(canReply("resolved")).toBe(true);
  });
  it("description limit is 4000 characters", () => {
    expect(SUPPORT_LIMITS.descriptionMax).toBe(4000);
    expect(validateTicketForm({ subject: "Login fails", description: "x".repeat(4001), contactNumber: "9876543210" })).toMatch(/4000/);
    expect(validateTicketForm({ subject: "Login fails", description: "x".repeat(4000), contactNumber: "9876543210" })).toBeNull();
  });
  it("subject and contact number are required", () => {
    expect(validateTicketForm({ subject: "  ", description: "", contactNumber: "9876543210" })).toMatch(/Subject/);
    expect(validateTicketForm({ subject: "Login fails", description: "", contactNumber: "" })).toMatch(/contact/);
  });
  it("attachments: 10 MB, allowed types, max 5 per ticket", () => {
    expect(validateAttachment({ size: 10 * 1024 * 1024, type: "application/pdf" }, 0)).toBeNull();
    expect(validateAttachment({ size: 10 * 1024 * 1024 + 1, type: "application/pdf" }, 0)).toMatch(/10 MB/);
    expect(validateAttachment({ size: 100, type: "application/x-msdownload" }, 0)).toMatch(/allowed/);
    expect(validateAttachment({ size: 100, type: "image/png" }, 5)).toMatch(/5/);
  });
  it("SLA state", () => {
    expect(slaState({ sla_due_at: "2026-01-01T10:00:00Z", first_response_at: "2026-01-01T09:00:00Z" })).toBe("met");
    expect(slaState({ sla_due_at: "2026-01-01T10:00:00Z", first_response_at: "2026-01-01T11:00:00Z" })).toBe("breached");
    expect(slaState({ sla_due_at: "2026-01-01T10:00:00Z" }, Date.parse("2026-01-01T11:00:00Z"))).toBe("breached");
    expect(slaState({ sla_due_at: null })).toBe("none");
  });
});
