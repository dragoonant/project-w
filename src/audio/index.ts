// Stub: replaced by the Web Audio manager below.
export const audio = {
  unlock(): void {},
  music(_id: string | null, _opts?: { fadeMs?: number }): void {},
  sfx(_id: string, _opts?: { gain?: number; rate?: number }): void {},
  voice(_id: string): Promise<void> { return Promise.resolve() },
  stopVoice(): void {},
}
