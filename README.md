# FloorPlan Sketch

**A lightweight, JSON-based 2D drawing app for house projects.**

Simple domain model for rooms, walls, doors, and dimensions that exports to SVG for printing.

## Why?

Most floor plan tools are either:
- Too complex (full CAD with 1000 features you don't need)
- Too locked down (proprietary formats, cloud-only, export limits)
- Too design-focused (interior design, not technical measurements)

This fills the gap: **simple technical sketches for house projects** with an open, version-controllable format.

## Features (Planned)

- **Phase 1 (MVP):** JSON schema + command-line JSON → SVG converter
- **Phase 2:** Web-based drawing UI with point-and-click
- **Phase 3:** Doors, windows, dimensions, print preview
- **Phase 4:** DXF export, templates, advanced features

## Status

🚧 **In Development** - Phase 1 (MVP)

See [PLAN.md](PLAN.md) for detailed roadmap.

## Quick Start

```bash
# Clone the repo
git clone https://github.com/chrisophus/floorplan-sketch.git
cd floorplan-sketch

# Install dependencies
npm install

# Run example
node src/floorplan-to-svg.js examples/simple-room.json
```

## Example JSON

```json
{
  "project": "Kitchen Remodel",
  "unit": "feet",
  "rooms": [
    {
      "id": "kitchen",
      "walls": [
        { "from": [0, 0], "to": [12, 0], "thickness": 0.5 }
      ],
      "annotations": [
        { "type": "dimension", "from": [0, 0], "to": [12, 0], "label": "12'" }
      ]
    }
  ]
}
```

## Philosophy

Build the tool you'd actually use. Start simple, stay focused, add features only when you feel the pain of not having them.

## Contributing

This is currently a personal project, but ideas and feedback are welcome via issues.

## License

MIT
