const SUPABASE_URL = "https://vdmvgafybznsdyfartfo.supabase.co";
const SUPABASE_KEY = "sb_publishable_4egi-T8Chh51lQA14lCe7A_fbT9NUF8";
const ENDPOINT = SUPABASE_URL + "/functions/v1/game-lobby";

export type GameLobbyCategory = {
  id: string;
  name: string;
  sort_order: number;
  is_active?: boolean;
};
export type GameLobbyGame = {
  id: string;
  category_id: string;
  admin_title: string;
  thumbnail_url: string;
  click_url?: string | null;
  sort_order: number;
  is_active?: boolean;
};
export type GameLobbyBanner = { id: string; image_url: string; sort_order: number; is_active: boolean };
export type GameLobbyResponse = {
  categories: GameLobbyCategory[];
  games: GameLobbyGame[];
  banners: GameLobbyBanner[];
  banner_url: string | null;
};

export async function gameLobbyRequest<T = unknown>(
  body: Record<string, unknown>,
  accessToken?: string
): Promise<T> {
  const token = accessToken || SUPABASE_KEY;
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_KEY,
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data.error === "string" ? data.error : "Game Lobby request failed.");
  }
  return data as T;
}

export function getPublicGameLobby() {
  return gameLobbyRequest<GameLobbyResponse>({ action: "lobby.list" });
}
