/** False until every xì dách screen is on `main`: the server refuses turning the game on and the UI hides the
 *  section. SIM-288 sets it to true. */
export const XIDACH_AVAILABLE: boolean = false;

export type XidachTable = { roomCode: string; roomName: string; roomDisabled: boolean };

/** `GET`/`PUT /api/xidach/settings` response (any member may read it). */
export type XidachSettingsView = {
  enabled: boolean;
  pointsOn: boolean;
  /** The event ranking is on, so no new round can open (PTS-02). */
  eventRunning: boolean;
  tables: XidachTable[];
};
