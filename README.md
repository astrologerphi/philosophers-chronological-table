# Chronicle of Minds — Philosophers' Chronological Table

An interactive horizontal chronological timeline for visualizing philosophers, writers, mathematicians, physicists, scientists, and thinkers who shaped civilization.

## Features

- **Horizontal Timeline (Past → Present)**: Smooth drag-to-pan, cursor-centered wheel zoom, era jump buttons, and adaptive time-axis ticks from BCE to present.
- **Gender Color Coding**:
  - **Blue**: Male
  - **Pink**: Female
  - **Grey**: Unknown / Other (including anonymous or collective authors)
- **Inheritance Highlighting & Editable Descriptions**: Selecting any thinker highlights both incoming ("Inherited from") and outgoing ("Influenced") arcs across the timeline, shows interactive tooltips on the arcs, and opens the inspector panel where every inheritance description can be edited inline.
- **Zoom-in Works Detail**: Zooming in on a thinker (via scroll wheel, double-clicking a bar, or clicking **Zoom to Works**) expands their bar to plot major works (`year` & `title`) directly along their lifespan.
- **Gemini API Structured Fetch (Non-recursive, Level 1)**: Add any figure by name and fetch structured lifespan, gender, works, and direct level-1 inheritances using the Gemini REST API.
- **Full CRUD & `localStorage` Persistence**: Add, edit, remove thinkers, works, and inheritance links; export/import JSON; or reset to the built-in sample dataset.

## Running Locally

```bash
npm install
npm run dev
```

### Gemini API Key

- **Local dev**: Place a gitignored `secrets.txt` in the repository root containing `gemini: YOUR_API_KEY` (automatically loaded in dev mode without bundling into `dist/`).
- **In-app / Static deployment**: Click the **Settings** icon in the top right to enter your Gemini API key (saved in browser `localStorage`) and choose a model.
