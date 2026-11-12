import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ClinicDataProvider, useClinicData } from "@/contexts/ClinicDataContext";
import { clinicService } from "../services";

vi.mock("../services", () => ({ clinicService: {
  getSchedules: vi.fn(), getAppointments: vi.fn(), updateAppointment: vi.fn(), getAppointment: vi.fn(),
} }));
vi.mock("@/modules/staff/services", () => ({ staffService: { getStaff: vi.fn().mockResolvedValue([]) } }));

const appointment = { id: "queue-test", status: "Waiting", tokenNo: 17, patientName: "Isolated QA", registrationNumber: "QA", doctorName: "QA Doctor" };
function wrapper({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}><ClinicDataProvider>{children}</ClinicDataProvider></QueryClientProvider>;
}
async function setup() {
  const hook = renderHook(() => useClinicData(), { wrapper });
  await waitFor(() => expect(hook.result.current.queue).toHaveLength(1));
  return hook;
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(clinicService.getSchedules).mockResolvedValue([]);
  vi.mocked(clinicService.getAppointments).mockResolvedValue([appointment] as any);
  vi.mocked(clinicService.getAppointment).mockResolvedValue(appointment as any);
});

describe("confirmed queue status updates", () => {
  for (const status of ["In Consultation", "Cancelled"] as const) {
    it(`keeps Waiting and refetches the record when ${status} fails`, async () => {
      vi.mocked(clinicService.updateAppointment).mockRejectedValue(new Error("Simulated write failure"));
      const hook = await setup();
      let error: unknown;
      await act(async () => {
        try { await hook.result.current.updateQueueStatus(appointment.id, status); } catch (e) { error = e; }
      });
      expect(error).toBeInstanceOf(Error);
      expect(hook.result.current.queue[0].status).toBe("Waiting");
      expect(clinicService.getAppointment).toHaveBeenCalledWith(appointment.id);
      hook.unmount();
    });
    it(`waits for persistence before showing ${status} and preserves identity`, async () => {
      let resolve: (value: any) => void = () => {};
      vi.mocked(clinicService.updateAppointment).mockImplementation(() => new Promise(r => { resolve = r; }));
      const hook = await setup();
      let update: unknown;
      act(() => { update = hook.result.current.updateQueueStatus(appointment.id, status); });
      expect(hook.result.current.queue[0].status).toBe("Waiting");
      await act(async () => { resolve({ ...appointment, status }); await update; });
      expect(hook.result.current.queue[0]).toMatchObject({ id: "queue-test", tokenNo: 17, status });
      hook.unmount();
    });
  }
  it("blocks duplicate writes for the same appointment", async () => {
    let resolve: (value: any) => void = () => {};
    vi.mocked(clinicService.updateAppointment).mockImplementation(() => new Promise(r => { resolve = r; }));
    const hook = await setup();
    let update: unknown;
    act(() => { update = hook.result.current.updateQueueStatus(appointment.id, "In Consultation"); });
    await act(async () => {
      try { await hook.result.current.updateQueueStatus(appointment.id, "Cancelled"); } catch { /* expected busy guard */ }
    });
    expect(clinicService.updateAppointment).toHaveBeenCalledTimes(1);
    await act(async () => { resolve({ ...appointment, status: "In Consultation" }); await update; });
    hook.unmount();
  });
  it("refetches a Cancelled record after a stale Start is rejected", async () => {
    vi.mocked(clinicService.updateAppointment).mockRejectedValue(new Error("Only a Waiting appointment can be started"));
    vi.mocked(clinicService.getAppointment).mockResolvedValue({ ...appointment, status: "Cancelled" } as any);
    const hook = await setup();
    await act(async () => {
      try { await hook.result.current.updateQueueStatus(appointment.id, "In Consultation"); } catch { /* expected transition rejection */ }
    });
    expect(clinicService.updateAppointment).toHaveBeenCalledWith("queue-test", { status: "In Consultation" }, "Waiting");
    expect(hook.result.current.queue[0]).toMatchObject({ id: "queue-test", tokenNo: 17, status: "Cancelled" });
    hook.unmount();
  });
  it("does not write when the appointment is missing", async () => {
    const hook = await setup();
    await expect(hook.result.current.updateQueueStatus("missing", "Cancelled")).rejects.toThrow("Appointment is unavailable");
    expect(clinicService.updateAppointment).not.toHaveBeenCalled();
    hook.unmount();
  });
  it("keeps the last confirmed status if failure recovery is also offline", async () => {
    vi.mocked(clinicService.updateAppointment).mockRejectedValue(new Error("Offline"));
    vi.mocked(clinicService.getAppointment).mockRejectedValue(new Error("Offline"));
    const hook = await setup();
    let error: unknown;
    await act(async () => {
      try { await hook.result.current.updateQueueStatus(appointment.id, "In Consultation"); } catch (e) { error = e; }
    });
    expect(String(error)).toContain("could not be refreshed");
    expect(hook.result.current.queue[0].status).toBe("Waiting");
    expect(hook.result.current.pendingQueueUpdates.size).toBe(0);
    hook.unmount();
  });
});