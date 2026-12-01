export interface Participant {
  id: string;
  name: string;
  photo: string;
  joined: boolean;
  ready: boolean;
}

export interface DrawTiming {
  startsAt: number;
  countdownEndsAt: number;
  revealAt: number;
}

export interface Lobby {
  id: string;
  title: string;
  participants: Participant[];
  draw: DrawTiming | null;
}

export type Session = {
  lobby: Lobby;
  serverTime: number;
} & (
  | { role: 'organizer' }
  | { role: 'participant'; participantId: string }
);

export type Recipient = Pick<Participant, 'id' | 'name' | 'photo'>;
