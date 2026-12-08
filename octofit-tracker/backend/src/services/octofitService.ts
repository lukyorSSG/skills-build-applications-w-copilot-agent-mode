import { Activity, Team, User, Workout } from '../models/index.js';
import mongoose from 'mongoose';

type InputObject = Record<string, unknown>;

function inputObject(input: unknown): InputObject {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw Object.assign(new Error('Request body must be an object'), { status: 400 });
  }
  return input as InputObject;
}

function requiredString(value: unknown, field: string) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw Object.assign(new Error(`${field} is required`), { status: 400 });
  }
  return value.trim();
}

function objectId(value: unknown, field: string) {
  if (typeof value !== 'string' || !mongoose.Types.ObjectId.isValid(value)) {
    throw Object.assign(new Error(`${field} must be a valid ID`), { status: 400 });
  }
  return new mongoose.Types.ObjectId(value);
}

export async function listActivities() {
  return Activity.find().lean();
}

export async function createActivity(input: unknown) {
  const body = inputObject(input);
  const userId = objectId(body.userId, 'userId');
  const teamId = objectId(body.teamId, 'teamId');
  const type = requiredString(body.type, 'type');
  const minutes = Number(body.minutes);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    throw Object.assign(new Error('minutes must be a positive number'), { status: 400 });
  }
  const occurredAt = body.occurredAt === undefined ? new Date() : new Date(String(body.occurredAt));
  if (Number.isNaN(occurredAt.getTime())) {
    throw Object.assign(new Error('occurredAt must be a valid date'), { status: 400 });
  }

  const [user, team] = await Promise.all([
    User.findById(userId).select('_id team'),
    Team.findById(teamId).select('_id'),
  ]);
  if (!user || !team) {
    throw Object.assign(new Error('User or team not found'), { status: 400 });
  }
  if (!user.team || user.team.toString() !== teamId.toString()) {
    throw Object.assign(new Error('Activity team must match the user team'), { status: 400 });
  }

  return Activity.create({ user: userId, team: teamId, type, minutes, points: minutes, occurredAt });
}

export async function listTeams() {
  return Team.find().lean();
}

export async function createTeam(input: unknown) {
  const body = inputObject(input);
  const name = requiredString(body.name, 'name');
  const mascot = requiredString(body.mascot, 'mascot');
  const memberIds = body.members === undefined ? [] : body.members;
  if (!Array.isArray(memberIds)) {
    throw Object.assign(new Error('members must be an array of user IDs'), { status: 400 });
  }
  const ids = memberIds.map((id) => objectId(id, 'member ID'));
  const uniqueIds = [...new Map(ids.map((id) => [id.toString(), id])).values()];
  const users = uniqueIds.length ? await User.find({ _id: { $in: uniqueIds } }).select('_id team') : [];
  if (users.length !== uniqueIds.length) {
    throw Object.assign(new Error('One or more team members do not exist'), { status: 400 });
  }

  const team = await Team.create({ name, mascot, members: uniqueIds });
  for (const user of users) {
    if (user.team && user.team.toString() !== team._id.toString()) {
      await Team.updateOne({ _id: user.team }, { $pull: { members: user._id } });
    }
    user.team = team._id;
    await user.save();
  }
  return team;
}

export async function getLeaderboard() {
  const totals = await Activity.aggregate<{ _id: mongoose.Types.ObjectId; totalPoints: number }>([
    { $group: { _id: '$team', totalPoints: { $sum: '$points' } } },
  ]);
  const teams = await Team.find({ _id: { $in: totals.map(({ _id }) => _id) } }).select('_id name').lean();
  const teamNames = new Map(teams.map(({ _id, name }) => [_id.toString(), name]));
  return totals
    .map(({ _id, totalPoints }) => ({ teamName: teamNames.get(_id.toString()), totalPoints }))
    .filter((entry): entry is { teamName: string; totalPoints: number } => entry.teamName !== undefined)
    .sort((left, right) => right.totalPoints - left.totalPoints)
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
}

export async function suggestWorkouts(userEmail: string) {
  const user = await User.findOne({ email: userEmail }).select('_id fitnessGoal').lean();
  if (!user) {
    throw Object.assign(new Error('User not found'), { status: 404 });
  }
  const activity = await Activity.findOne({ user: user._id }).sort({ occurredAt: -1 }).select('type').lean();
  const typeFocus: Record<string, string> = {
    cycle: 'endurance',
    run: 'endurance',
    strength: 'strength',
    walk: 'endurance',
    yoga: 'mobility',
  };
  const preferredFocus = (activity && typeFocus[activity.type.toLowerCase()]) || user.fitnessGoal.toLowerCase();
  const workouts = await Workout.find().lean();
  return workouts
    .map((workout) => ({
      ...workout,
      reason: workout.focus.toLowerCase() === preferredFocus
        ? `Matches your ${preferredFocus} activity pattern`
        : `Suggested based on your ${user.fitnessGoal} fitness goal`,
      match: workout.focus.toLowerCase() === preferredFocus,
    }))
    .sort((left, right) => Number(right.match) - Number(left.match))
    .map(({ match: _match, ...workout }) => workout);
}

export { User };
