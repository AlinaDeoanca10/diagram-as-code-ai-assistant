import { describe, expect, it, vi } from "vitest";

import hotelResponse from "../test/hotelGenerateResponse.json";
import { HOTEL_BOOKING_EXAMPLE } from "../data/examples";
import { ApiError, extractErrorDetails, generateArchitecture, validateDescription } from "./apiClient";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("validateDescription", () => {
  it("rejects blank input", () => {
    expect(validateDescription("   \n")).toMatch(/enter an architecture description/i);
  });

  it("rejects input over the backend limit", () => {
    expect(validateDescription("a".repeat(20001))).toMatch(/too long/i);
  });

  it("accepts the example", () => {
    expect(validateDescription(HOTEL_BOOKING_EXAMPLE)).toBeNull();
  });
});

describe("extractErrorDetails", () => {
  it("reads FastAPI HTTPException string details", () => {
    expect(extractErrorDetails({ detail: "first problem; second problem" })).toEqual([
      "first problem",
      "second problem",
    ]);
  });

  it("reads Pydantic validation error lists", () => {
    const body = {
      detail: [{ loc: ["body", "description"], msg: "Value error, Description cannot be blank" }],
    };
    expect(extractErrorDetails(body)).toEqual(["description: Description cannot be blank"]);
  });
});

describe("generateArchitecture", () => {
  it("posts the description and returns the backend response unchanged", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(hotelResponse));
    const result = await generateArchitecture(HOTEL_BOOKING_EXAMPLE, {
      baseUrl: "http://api.test",
      fetchImpl,
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "http://api.test/api/architecture/generate?parser=deberta",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ description: HOTEL_BOOKING_EXAMPLE }),
      }),
    );
    expect(result).toEqual(hotelResponse);
    expect(result.mode).toBe("rules_demo");
  });

  it("does not call the backend for blank input", async () => {
    const fetchImpl = vi.fn();
    await expect(generateArchitecture("  ", { fetchImpl })).rejects.toMatchObject({
      kind: "validation",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("maps 422 responses to validation errors with details", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(jsonResponse({ detail: "Architecture has more than one possible main software system." }, 422));
    const error = await generateArchitecture("Something", { fetchImpl }).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.kind).toBe("validation");
    expect(error.details).toEqual(["Architecture has more than one possible main software system."]);
  });

  it("maps fetch failures to network errors", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(
      generateArchitecture("Something", { fetchImpl, baseUrl: "http://localhost:8000" }),
    ).rejects.toMatchObject({ kind: "network" });
  });

  it("maps 5xx responses to server errors", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ detail: "Internal Server Error" }, 500));
    await expect(generateArchitecture("Something", { fetchImpl })).rejects.toMatchObject({
      kind: "server",
      status: 500,
    });
  });

  it("rejects responses that do not match the contract", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ unexpected: true }));
    await expect(generateArchitecture("Something", { fetchImpl })).rejects.toMatchObject({
      kind: "invalid_response",
    });
  });
});