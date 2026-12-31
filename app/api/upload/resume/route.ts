import { NextResponse } from "next/server";

import { ApiResponse } from "@/types/api";
import { withApplicationWrite } from "@/lib/apply/write";
import { deletePendingResume, putPendingResume } from "@/lib/storage/resume";

export const POST = withApplicationWrite(
  "resume",
  async (currentUser, request) => {
    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json(
        { success: false, message: "Invalid upload." },
        { status: 400 },
      );
    }
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          message: "Validation error",
          error: "No file provided",
        },
        { status: 400 },
      );
    }

    if (file.type !== "application/pdf") {
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          message: "Validation error",
          error: "Only PDF files are allowed",
        },
        { status: 400 },
      );
    }

    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          message: "Validation error",
          error: "File size must be less than 5MB",
        },
        { status: 400 },
      );
    }

    try {
      const buffer = Buffer.from(await file.arrayBuffer());
      // file.type is whatever the browser claims. Real PDFs start with "%PDF-".
      if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
        return NextResponse.json<ApiResponse>(
          {
            success: false,
            message: "Validation error",
            error: "Only PDF files are allowed",
          },
          { status: 400 },
        );
      }
      const key = await putPendingResume(currentUser.id, buffer);

      // A concurrent draft can still save the previous key. Leave abandoned
      // pending uploads to the bucket lifecycle, like other unsaved uploads.
      return NextResponse.json<ApiResponse<{ key: string }>>({
        success: true,
        message: "File uploaded successfully",
        data: { key },
      });
    } catch (error) {
      console.error("Error uploading file:", error);
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          message: "Internal server error",
          error: "Failed to upload file",
        },
        { status: 500 },
      );
    }
  },
);

export const DELETE = withApplicationWrite(
  "resume",
  async (currentUser, request) => {
    const key = (await request.json().catch(() => null))?.key;

    if (!key || typeof key !== "string") {
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          message: "Validation error",
          error: "Missing required field: key",
        },
        { status: 400 },
      );
    }

    try {
      await deletePendingResume(currentUser.id, key);
      return NextResponse.json<ApiResponse>({
        success: true,
        message: "File deleted successfully",
      });
    } catch (error) {
      console.error("Error deleting file:", error);
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          message: "Internal server error",
          error: "Failed to delete file",
        },
        { status: 500 },
      );
    }
  },
);
