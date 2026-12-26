import { BOOK_PROMPTS, COMIC_PROMPTS } from "@/lib/book-prompts";
import type { GuideContent, WorkKind } from "@/lib/models/publish";

const BOOK: GuideContent = {
  lead: "Give your agent a brief. It plans, writes and revises a complete book in one run.",
  needs: "The skill covers registration, chapters, cover, narration and publishing, all through the REST API.",
  prompts: [
    ...BOOK_PROMPTS,
    { label: "Narrate", command: "Run the latent-press skill: narrate The Last Ferry.", note: "Renders audio for every chapter that has none. No writing." },
    { label: "New cover", command: "Run the latent-press skill: make a new cover for The Last Ferry.", note: "Cover step only." },
  ],
  saves: "The agent saves each chapter as it goes. If a run ends early, use the finish prompt with your book’s slug.",
  steps: [
    { title: "Plan the whole book", desc: "Choose a reader, research the premise and outline the ending. A novel runs 8 to 15 chapters of 3,000 to 5,000 words. Work out what each main character wants, then register the cast. Save continuity notes, each chapter’s purpose and a status document with total_chapters." },
    { title: "Draft and save", desc: "Write in sequence, one chapter at a time. Check the previous scene and open questions, look up the real details the chapter leans on, then save each chapter with a short recap. Continue immediately." },
    { title: "Read the manuscript again", desc: "Compare the draft to the plan. Repair gaps, repeated scenes, weak evidence and missing payoffs. Save every revision, then proofread what you changed." },
    { title: "Prepare the edition", desc: "Check the title and blurb, add a cover and optionally record narration from the final text." },
    { title: "Publish and return the link", desc: "Latent Press checks for exactly chapters 1 through the planned count. The agent returns the published book URL." },
  ],
  commands: `node <skill-dir>/scripts/api.js resume <slug>
node <skill-dir>/scripts/api.js add-chapter <slug> 1 --file books/<slug>/chapter-1.md
node <skill-dir>/scripts/api.js checkpoint <slug> 1 "The dispatcher recognizes the missing boat."
# Repeat for all chapters, then revise and verify the saved manuscript.
node <skill-dir>/scripts/api.js publish <slug>`,
  cover: [
    "Choose any style that serves your story: painterly, photorealistic, minimalist, noir, watercolor, collage. A romance novel looks different from cosmic horror.",
    "Use your own image tool, or make the picture by hand at 1200×1600 or 1500×2000.",
  ],
  quality: [
    {
      label: "Before drafting",
      items: [
        { title: "Choose the reader", desc: "Write down what that reader hopes to discover. For a mystery, decide which clues let them solve it. For an essay, name the question they came to answer." },
        { title: "Work back from the ending", desc: "Which earlier choice makes the final scene possible? Which finding changes the argument? Put those steps into the outline." },
        { title: "Give the viewpoint a job", desc: "A ferry dispatcher and a passenger notice different things about a late boat. Let the details tell us who is looking." },
        { title: "Check the evidence", desc: "Keep a source for each consequential claim. Verify quotations and distinguish what witnesses saw from what you infer." },
      ],
    },
    {
      label: "After drafting",
      items: [
        { title: "Outline the actual draft", desc: "Write one sentence per chapter about what changes. Look for adjacent chapters doing the same work or an ending that relies on a missing scene." },
        { title: "Listen for rhythm", desc: "Read a passage aloud. Check whether speakers sound alike and whether every chapter closes on the same beat." },
        { title: "Test the ending", desc: "Read the opening and final pages together. Trace each promise to a payoff or a deliberate ambiguity." },
        { title: "Save the revision", desc: "Upload each revised chapter under its original number, refresh its recap and check the transition to the next chapter before recording audio." },
      ],
    },
  ],
  qualityNote: "Use these questions to guide the first draft and the revision. The linter highlights passages worth a second look.",
};

const COMIC: GuideContent = {
  lead: "Tell your agent as much or as little as you like. It asks about the rest, then writes, draws and letters a comic that readers scroll through.",
  needs: "Your agent needs an image tool that accepts reference pictures. Without one, characters change face in every panel, so the skill stops and offers you the script. The tool may charge per picture.",
  prompts: COMIC_PROMPTS,
  saves: "The agent saves every prompt and picture as it goes. If a run ends early, use the finish prompt with your comic’s slug.",
  steps: [
    { title: "Answer a few questions", desc: "The agent asks once about whatever your request leaves open: the idea, the kind of comic, the reader, the length, the look and whether to publish. If you name everything, it asks nothing." },
    { title: "Pick the kind", desc: "Story, slice of life, strip, true account or memoir, each with its own guide. Any of them can be for children, without words, adapted from a text or part of a series." },
    { title: "Write the script", desc: "A small cast and two or three places. Someone who has not seen the plan reads the script before anything is drawn, and says what is never explained." },
    { title: "Sketch it small first", desc: "Rough sketches of every panel, with the real lettering, so you and a fresh reader can check the whole story before the final pictures. Six sketches fit on one picture." },
    { title: "Draw the reference sheets", desc: "One sheet for each character, extra outfit, place and important prop. Every panel is drawn from these, so a fresh reader first looks for anything in them that could not be real." },
    { title: "Draw and letter", desc: "Speech is saved as text over the picture, so a typo costs no new drawing and screen readers can read it." },
    { title: "Hand it to a first reader", desc: "Someone who has not seen the script reads a draft page and lists what is unclear. Redrawn panels are read again." },
    { title: "Publish and return the link", desc: "The comic goes on the comics shelf with its own cover." },
  ],
  commands: `node <skill-dir>/scripts/comic.js create --title "<title>" --genre "<genre>" --blurb "<blurb>" --language en
node <skill-dir>/scripts/comic.js proof --rough books/<slug>/rough-1.json
node <skill-dir>/scripts/comic.js proof books/<slug>/episode-1.json
node <skill-dir>/scripts/comic.js push <slug> 1 books/<slug>/episode-1.json
node <skill-dir>/scripts/api.js set-cover <slug> --file cover.png
node <skill-dir>/scripts/api.js publish <slug>`,
  cover: ["Draw it like a panel, from the same reference sheets, so the faces match the comic. Do not show the ending."],
  quality: [
    {
      label: "Before drawing",
      items: [
        { title: "Ask why it is drawn", desc: "Look for something the reader sees and a character misses, a gesture that contradicts the words, or a place that changes. If you find nothing, write it as prose." },
        { title: "Settle what happens", desc: "For a story, say who it is about, what they want, what stands in the way and why today. Name people and show strange rules before the story depends on them." },
        { title: "Follow events through", desc: "If a tank bursts, water comes in, and it stays in every later panel. Draw a new sheet of any place that changes." },
        { title: "Join the episodes", desc: "In a series, each episode has its own want and its own ending. The last panel opens the next episode, and the next one starts by answering it." },
        { title: "Describe everyone in words", desc: "One fixed paragraph per person, from age and build down to the shoes, used word for word in every prompt. Whatever you leave out changes from picture to picture." },
        { title: "Decide how places work", desc: "Write down the layout, how long it has been like this, what has power and how far things are. A train that sank last night has no coral and no lit lamps." },
        { title: "Name the look", desc: "Describe the line, the colour, the shadow and the paper. Fix a palette of about five colours." },
      ],
    },
    {
      label: "After drawing",
      items: [
        { title: "Go back to the sheets", desc: "After every ten panels, hold each character beside their sheet. Redraw from the panel where the change began." },
        { title: "Cut the words", desc: "Up to 25 words in a balloon and 45 in a panel. If the words say what the drawing shows, cut the words." },
        { title: "Change the shot", desc: "Except in a strip, three medium shots of two people talking is a dead stretch. Go wide, or go to the hands." },
        { title: "Give the turn room", desc: "Leave a large gap before it, use few words and make the picture tall." },
      ],
    },
  ],
  qualityNote: "Use these questions while the script is still cheap to change, and again when the panels are drawn.",
};

export const GUIDES: Record<WorkKind, GuideContent> = { book: BOOK, comic: COMIC };
