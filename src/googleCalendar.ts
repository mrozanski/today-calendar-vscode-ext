export interface CalendarEvent {
  id: string;
  title: string;
  start: string;  // ISO datetime or date string
  end: string;
  allDay: boolean;
  color: string;
  calendarName: string;
}

const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';

// Google Calendar color ID → hex mapping
const COLOR_ID_MAP: Record<string, string> = {
  '1': '#7986CB',  // Lavender
  '2': '#33B679',  // Sage
  '3': '#8E24AA',  // Grape
  '4': '#E67C73',  // Flamingo
  '5': '#F6BF26',  // Banana
  '6': '#F4511E',  // Tangerine
  '7': '#039BE5',  // Peacock
  '8': '#616161',  // Graphite
  '9': '#3F51B5',  // Blueberry
  '10': '#0B8043', // Basil
  '11': '#D50000', // Tomato
};

interface GCalCalendar {
  id: string;
  summary: string;
  backgroundColor?: string;
  colorId?: string;
  accessRole?: string;
}

interface GCalEvent {
  id: string;
  summary?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  status?: string;
}

export async function fetchTodayEvents(accessToken: string): Promise<CalendarEvent[]> {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

  const calListRes = await fetch(`${CALENDAR_API}/users/me/calendarList?maxResults=50`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!calListRes.ok) {
    const body = await calListRes.text();
    throw new Error(`Failed to fetch calendar list (${calListRes.status}): ${body}`);
  }

  const calList = await calListRes.json() as { items: GCalCalendar[] };
  const calendars = calList.items || [];

  const results = await Promise.allSettled(
    calendars.map(cal => {
      const color =
        cal.backgroundColor ||
        COLOR_ID_MAP[cal.colorId || ''] ||
        '#039BE5';
      return fetchEventsForCalendar(accessToken, cal.id, cal.summary, color, startOfDay, endOfDay);
    })
  );

  const allEvents: CalendarEvent[] = [];
  for (const result of results) {
    if (result.status === 'fulfilled') {
      allEvents.push(...result.value);
    }
    // silently skip calendars that fail (e.g. no read permission)
  }

  return allEvents.sort((a, b) => {
    // All-day events sort to top, then by start time
    if (a.allDay !== b.allDay) { return a.allDay ? -1 : 1; }
    return a.start.localeCompare(b.start);
  });
}

async function fetchEventsForCalendar(
  accessToken: string,
  calendarId: string,
  calendarName: string,
  color: string,
  timeMin: Date,
  timeMax: Date
): Promise<CalendarEvent[]> {
  const params = new URLSearchParams({
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '50',
  });

  const res = await fetch(
    `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events?${params}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (!res.ok) { return []; }

  const data = await res.json() as { items?: GCalEvent[] };
  const items = data.items || [];

  return items
    .filter(item => item.status !== 'cancelled')
    .map(item => {
      const startDt = item.start?.dateTime;
      const startD = item.start?.date;
      const endDt = item.end?.dateTime;
      const endD = item.end?.date;

      return {
        id: item.id,
        title: item.summary || '(No title)',
        start: startDt || startD || '',
        end: endDt || endD || '',
        allDay: !startDt && !!startD,
        color,
        calendarName,
      };
    });
}
