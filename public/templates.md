# Templates

Prompt templates for AI Orchestrator. Each template is a `## Name` heading followed by the prompt.
`{{input}}` marks where your own text goes: the cursor lands there when you pick the template.
Import this format from the Templates menu, or ask an AI to write more in the same format.

## Code review
Review this code for bugs, security issues and anything unclear. List the problems from most to least serious, each with the line it's on and a fix. Then show the corrected code.

{{input}}

## Debug an error
Here is an error. Tell me the most likely cause, how to confirm it, and the fix. If you need more context, say exactly what to show you.

{{input}}

## Explain simply
Explain this as if I'm new to it: what it is, why it matters, and one small example. Keep it short.

{{input}}

## Summarize
Summarize this in at most 5 bullet points, then one line on what I should do next.

{{input}}

## Commit message
Write a conventional commit message (type(scope): summary, under 72 characters, then a short body) for these changes. No sign-off lines.

{{input}}

## Pull request description
Write a pull request description for these changes: what changed, why, and how it was tested, in short bullet points.

{{input}}

## Reply to an email
Draft a short, friendly reply to this email in a clear, casual tone. Keep any dates and numbers exactly as they are.

{{input}}

## Plan my day
Look at my calendar and tasks for today and make a realistic plan: what to do first, what can wait, and where the free time is. Keep it to one screen.

## Meeting notes to actions
Turn these notes into a list of decisions and action items, each with an owner and a due date if one was mentioned.

{{input}}

## Translate EN and ID
Translate this between English and Indonesian (into whichever language it isn't written in). Keep the meaning and tone; don't translate code or names.

{{input}}

## Brainstorm
Give me 10 different ideas for this, from safe to bold. Then pick the best 3 and say why in one line each.

{{input}}
