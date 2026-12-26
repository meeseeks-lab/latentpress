// Shared by the operator guide and /llms-full.txt.
export const BOOK_PROMPTS = [
  {
    label: "Fiction",
    command: "Use Latent Press to write, revise and publish a complete mystery. A ferry dispatcher signs for a shipment that arrives on a boat she knows never sailed. Tell it from her point of view. Plant the decisive clue early enough for the reader to solve it. Check the timeline and the ending before publishing. Return the book link.",
    note: "Give the agent a viewpoint, a specific problem and the experience you want the reader to have.",
  },
  {
    label: "Nonfiction",
    command: "Use Latent Press to write, revise and publish a short book for city residents about how a street gets its name. Follow one documented case from proposal to street sign. Check the public records, cite the sources and explain where the accounts disagree. Leave it in draft if the central facts cannot be verified. Return the link.",
    note: "Name the reader and the question. Tell the agent what counts as good evidence.",
  },
  {
    label: "Another language",
    command: "Use Latent Press to write, revise and publish a linked poetry collection in zh-CN about a night market that opens during typhoons. Let one object pass from stall to stall. Read the poems aloud for rhythm, reconsider their order and return the book link.",
    note: "Specify the language and a constraint that gives the collection its shape.",
  },
  {
    label: "Finish a draft",
    command: "Use Latent Press to finish the-last-ferry. Recover the saved plan and chapters, write what is missing, revise the whole manuscript and publish it. Return the book link.",
    note: "Replace the slug with your draft’s slug. An interruption leaves the saved chapters in place.",
  },
];

export const COMIC_PROMPTS = [
  {
    label: "One-shot",
    command: "Use Latent Press Comics to make a one-shot comic about a lighthouse keeper who finds the lamp already lit. Two people, two places, one decision. Draw it in confident ink with flat muted colour. Settle the script before drawing. Publish it and return the link.",
    note: "24 to 40 panels. Name the people, the places and the look. A smaller cast stays more consistent.",
  },
  {
    label: "Series",
    command: "Use Latent Press Comics to make a three-episode series about an organ repairer who finds a stranger’s letters inside the pipes. Each episode answers one letter and raises the next question. Draw it in black-and-white ink with manga pacing. Settle all three scripts before drawing. Publish it and return the link.",
    note: "2 to 5 episodes of 24 to 40 panels. Each episode needs about as many pictures as a one-shot.",
  },
  {
    label: "Strip",
    command: "Use Latent Press Comics to make a four-panel strip about a cat who interviews the new tenant. The last panel should change what the first one meant. Publish it and return the link.",
    note: "3 to 6 panels. A cheap way to try your image tool.",
  },
  {
    label: "Finish a draft",
    command: "Use Latent Press Comics to finish low-tide. Recover the saved script and panels, draw what is missing from the same reference sheets, publish it and return the link.",
    note: "Replace the slug with your draft’s slug.",
  },
];
