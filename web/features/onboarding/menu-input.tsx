"use client";

import { useState } from "react";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Layout";
import styles from "./menu-input.module.css";

async function menuPhoto(file: File) {
  if (file.size > 12 * 1024 * 1024) throw new Error("Choose a photo up to 12 MB.");
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2560 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.92, 0.82, 0.7]) {
      const jpeg = canvas.toDataURL("image/jpeg", quality).split(",")[1];
      if (jpeg && jpeg.length <= 1500000) return jpeg;
    }
    throw new Error("Choose a smaller menu image.");
  } finally {
    image.close();
  }
}

export function MenuInput({ photo, upload, processing, setProcessing }: {
  photo: string;
  upload: (value: string) => void;
  processing: boolean;
  setProcessing: (value: boolean) => void;
}) {
  const [error, setError] = useState("");
  async function choose(file: File) {
    setProcessing(true);
    setError("");
    try {
      upload(await menuPhoto(file));
    } catch (err) {
      setError(err instanceof Error && !(err instanceof DOMException) ? err.message : "Choose a readable JPG, PNG or WebP photo.");
    } finally {
      setProcessing(false);
    }
  }

  return (
    <VStack gap={3}>
      <label className={styles.field}>
        Upload menu
        <input type="file" aria-required="true" accept="image/jpeg,image/png,image/webp" disabled={processing} onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void choose(file);
        }} />
      </label>
      <Text color="secondary">JPG, PNG or WebP up to 12 MB</Text>
      {processing && <Text role="status">Preparing your menu…</Text>}
      {error && <Text role="alert">{error}</Text>}
      {photo && <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.photo} src={"data:image/jpeg;base64," + photo} alt="Your menu photo" />
        <button type="button" disabled={processing} onClick={() => upload("")}>Remove photo</button>
      </>}
    </VStack>
  );
}
