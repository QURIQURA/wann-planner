import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

/**
 * WANN's data access for the board tools. Per-app file: PILOT has its own version with the same
 * exports (see docs/CONNECTED_WORKSPACE.md, "공유 파일").
 */
type Tables = Database["public"]["Tables"];
export type DesignMoodboard = Tables["design_moodboards"]["Row"];
export type DesignMoodboardItem = Tables["design_moodboard_items"]["Row"];

export async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("Not signed in");
  return data.user.id;
}

export const designMoodboardsQuery = () =>
  queryOptions({
    queryKey: ["design_moodboards"],
    queryFn: async (): Promise<DesignMoodboard[]> => {
      const { data, error } = await supabase
        .from("design_moodboards")
        .select("*")
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

export const designMoodboardItemsQuery = (boardId: string) =>
  queryOptions({
    queryKey: ["design_moodboard_items", boardId],
    queryFn: async (): Promise<DesignMoodboardItem[]> => {
      const { data, error } = await supabase
        .from("design_moodboard_items")
        .select("*")
        .eq("board_id", boardId)
        .order("z_index");
      if (error) throw error;
      return data;
    },
  });

/** Personal images live in a private bucket; rows keep "storage:<path>", never a public address. */
const BUCKET = "design-board-images";
const PREFIX = "storage:";

export async function uploadBoardImage(path: string, body: Blob, contentType?: string) {
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, body, contentType ? { contentType } : undefined);
  if (error) throw error;
  return PREFIX + path;
}

export const isPrivateBoardImage = (src: string) => src.startsWith(PREFIX);

/** Address the browser can load right now. */
export async function boardImageSrc(src: string): Promise<string> {
  if (!isPrivateBoardImage(src)) return src;
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(src.slice(PREFIX.length), 60 * 60);
  if (error) throw error;
  return data.signedUrl;
}
