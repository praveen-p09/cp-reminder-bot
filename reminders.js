// Decides which reminders are due and what they say. No network or database access.
import { DateTime } from "luxon";

const capitalize = (str) => str.charAt(0).toUpperCase() + str.slice(1);
const getPlatformName = (host) => capitalize(host.split(".")[0]);

export const escapeMarkdownV2 = (text) =>
  text.replace(/([_*[\]()~`>#+-=|{}.!])/g, "\\$1");

// format contest message with timezone conversion
const formatContestMessage = (contest, timezone) => {
  const formatTime = (iso) =>
    escapeMarkdownV2(
      DateTime.fromISO(iso, { zone: "utc" })
        .setZone(timezone)
        .toFormat("d LLLL yyyy  h:mm a (z)")
    );
  const hours = Math.floor(contest.duration / 3600);
  const minutes = Math.round((contest.duration % 3600) / 60);
  return (
    `📢 *${escapeMarkdownV2(contest.event)}*\n` +
    `🌐 *Platform:* ${escapeMarkdownV2(getPlatformName(contest.host))}\n` +
    `⏳ *Duration:* ${escapeMarkdownV2(`${hours} hr ${minutes} min`)}\n` +
    `🕒 *Start:* ${formatTime(contest.start)}\n` +
    `🕒 *End:* ${formatTime(contest.end)}\n` +
    `🔗 *Join Here:* [Click Here](${escapeMarkdownV2(contest.href)})`
  );
};

export const findDueReminders = (contests, subscribers, sentIds, now) => {
  const due = [];
  for (const { chat_id, timezone } of subscribers) {
    for (const contest of contests) {
      const start = DateTime.fromISO(contest.start, { zone: "utc" });
      const hoursLeft = start.diff(now, "hours").hours;
      if (hoursLeft <= 0 || hoursLeft > 24) continue;

      const type = hoursLeft <= 1 ? "1hr" : "24hr";
      const host = getPlatformName(contest.host);
      const id = `${chat_id}-${host}-${contest.id}-${type}`;
      if (sentIds.has(id)) continue;

      const title =
        type === "1hr"
          ? "🔥 *Reminder:* Contest starts within an hour\\!"
          : "⏳ *Reminder:* Contest within 24 hours\\!";
      due.push({
        // Includes the start time, so a rescheduled contest is a new reminder.
        key: `${id}-${contest.start}`,
        text: `${title}\n${formatContestMessage(contest, timezone)}`,
        record: {
          chat_id,
          contest_id: contest.id,
          reminder_type: type,
          contest_start: contest.start,
          host,
        },
      });
    }
  }
  return due;
};
