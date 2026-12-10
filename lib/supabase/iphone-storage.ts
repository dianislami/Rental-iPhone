
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<
  ReturnType<typeof createClient>
>;

const BUCKET = "iphone-images";
const MAX_FILE_SIZE = 5 * 1024 * 1024;

export async function uploadIphoneImage(
  supabase: SupabaseServerClient,
  imageDataUrl: string
) {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/]+={0,2})$/i.exec(
    imageDataUrl
  );

  if (!match) {
    throw new Error("Format gambar tidak valid.");
  }

  const rawMime = match[1].toLowerCase();

  const contentType =
    rawMime === "image/jpg" ? "image/jpeg" : rawMime;

  const base64 = match[2];

  if (base64.length > Math.ceil(MAX_FILE_SIZE / 3) * 4 + 4) {
    throw new Error("Ukuran gambar maksimal 5 MB.");
  }

  const buffer = Buffer.from(base64, "base64");

  if (!buffer.length || buffer.length > MAX_FILE_SIZE) {
    throw new Error("Ukuran gambar tidak valid atau melebihi 5 MB.");
  }

  const extension =
    contentType === "image/jpeg"
      ? "jpg"
      : contentType.split("/")[1];

  const filePath = `iphones/${randomUUID()}.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(filePath, buffer, {
      contentType,
      cacheControl: "31536000",
      upsert: false,
    });

  if (uploadError) {
    throw new Error(
      `Gagal mengunggah gambar: ${uploadError.message}`
    );
  }

  const { data } = supabase.storage
    .from(BUCKET)
    .getPublicUrl(filePath);

  return {
    publicUrl: data.publicUrl,
    filePath,
  };
}
