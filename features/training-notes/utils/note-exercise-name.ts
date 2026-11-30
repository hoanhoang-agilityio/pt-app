import { isUntouchedName } from "@/features/exercise-library/utils/exercise-names";

// The live exercise a note item points at, as found by findExerciseLinks.
interface LinkedName {
  name: string;
  nameKeys: string[];
}

// A note keeps a snapshot of the exercise name. Read-time rule (nothing is
// rewritten in the database): when the ref still resolves and the snapshot is
// still one of the exercise's own names, show the exercise's name in the app
// language; a name the PT edited by hand, or a ref that no longer resolves,
// shows as stored.
export const displayExerciseName = (
  storedName: string,
  link: LinkedName | null | undefined,
) =>
  link && isUntouchedName(storedName, link.nameKeys) ? link.name : storedName;
