import type { Question } from "survey-core";

// Whether the field is an included field (SPEC 6.3): its visibility condition
// and its page's are true.
export function isIncluded(question: Question): boolean {
  return question.isVisible && question.isParentVisible;
}
