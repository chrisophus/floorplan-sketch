# FloorPlan Sketch - Project Plan

## Overview

A lightweight, JSON-based 2D drawing app for house projects. Simple domain model for rooms, walls, doors, and dimensions that exports to SVG for printing.

## Goals

1. **Simple & Focused** - Just what you need for house projects, nothing more
2. **Open Format** - JSON you can read, edit, version control
3. **Dimension-First** - Built around measurements, not graphic design
4. **Print-Ready** - Export to SVG/PDF for actual use

## Non-Goals

- Not a full CAD system
- Not 3D modeling
- Not interior design with furniture libraries
- Not collaborative/cloud-based

## Architecture

### Domain Model (JSON)

```json
{
  "project": "Kitchen Remodel",
  "unit": "feet",
  "scale": 0.25,  // 1/4" = 1'
  "rooms": [
    {
      "id": "kitchen",
      "name": "Kitchen",
      "position": { "x": 0, "y": 0 },
      "walls": [
        {
          "id": "wall-n",
          "from": { "x": 0, "y": 0 },
          "to": { "x": 12, "y": 0 },
          "thickness": 0.5
        }
      ],
      "doors": [
        {
          "id": "door-main",
          "wall": "wall-n",
          "position": 3,  // feet from wall start
          "width": 3,
          "swing": "in-right"
        }
      ],
      "windows": [
        {
          "id": "window-1",
          "wall": "wall-n",
          "position": 8,
          "width": 4,
          "height": 3
        }
      ],
      "annotations": [
        {
          "type": "dimension",
          "from": { "x": 0, "y": 0 },
          "to": { "x": 12, "y": 0 },
          "label": "12'",
          "orientation": "horizontal"
        },
        {
          "type": "note",
          "position": { "x": 6, "y": 5 },
          "text": "Kitchen 12' x 10'"
        }
      ]
    }
  ]
}
```

### Tech Stack

**Core:**
- Node.js + TypeScript (or vanilla JS to start)
- Web-based UI (HTML Canvas or SVG manipulation)
- JSON as native format

**Libraries to consider:**
- SVG.js or Paper.js for canvas rendering
- dxf-writer for optional DXF export
- Simple HTTP server for local dev

**Future:**
- Electron wrapper for desktop app (optional)
- Mobile-friendly interface

## Phases

### Phase 1: Core Model & SVG Export (MVP)

**Scope:**
- JSON schema for rooms, walls, basic shapes
- Command-line tool: JSON → SVG
- Validate the core concept works

**Deliverables:**
- `schema.json` - JSON schema definition
- `floorplan-to-svg.js` - Converter script
- Example files: `examples/simple-room.json`
- README with usage

**Success criteria:**
- Can define a simple room in JSON
- Generates printable SVG with dimensions
- SVG opens in browser, prints correctly

### Phase 2: Web UI - Basic Drawing

**Scope:**
- Browser-based editor
- Point-and-click to add walls
- Real-time dimension display
- Save/load JSON files

**Deliverables:**
- `index.html` + `app.js` - Web UI
- Local file system integration
- Export to SVG button

**Success criteria:**
- Can draw a room without editing JSON
- Dimensions auto-calculate and display
- Export produces same quality as Phase 1

### Phase 3: Features & Polish

**Scope:**
- Doors and windows with proper symbols
- Grid/snap system for alignment
- Layers (walls, dimensions, notes)
- Print preview
- Undo/redo

**Deliverables:**
- Enhanced UI with toolbar
- Multiple export formats (SVG, PDF, PNG)
- Keyboard shortcuts
- Documentation

### Phase 4: Advanced (Future)

**Scope:**
- DXF export for CAD compatibility
- Template library (common room sizes)
- Multi-room/floor plans
- Measurement tools (area calculation)
- Mobile version

## File Structure

```
floorplan-sketch/
├── README.md
├── PLAN.md
├── schema.json          # JSON schema
├── package.json
├── src/
│   ├── core/
│   │   ├── model.js     # Domain objects (Room, Wall, etc.)
│   │   ├── parser.js    # JSON ↔ Model
│   │   └── validator.js # Schema validation
│   ├── export/
│   │   ├── svg.js       # Model → SVG
│   │   └── dxf.js       # Model → DXF (future)
│   └── ui/
│       ├── app.js       # Main UI logic
│       ├── canvas.js    # Drawing canvas
│       └── toolbar.js   # UI controls
├── web/
│   ├── index.html
│   └── styles.css
├── examples/
│   ├── simple-room.json
│   ├── kitchen.json
│   └── bathroom.json
└── tests/
    └── model.test.js
```

## Design Decisions

### Why JSON over SVG directly?

- **Semantic** - "room with 4 walls" not "4 rectangles"
- **Editable** - Easy to tweak dimensions by hand
- **Portable** - Version control, diff-friendly
- **Flexible** - Can export to multiple formats

### Why SVG as primary output?

- **Print-ready** - Scales perfectly
- **Standard** - Opens anywhere
- **Editable** - Can touch up in Inkscape/Illustrator
- **Lightweight** - No binary bloat

### Units & Scale

- Default: feet/inches (US construction standard)
- Metric support via `unit` field
- Scale defined per-project (1/4" = 1' is common)

## Timeline Estimate

- **Phase 1 (MVP):** 2-3 days
- **Phase 2 (Web UI):** 1 week
- **Phase 3 (Polish):** 1-2 weeks
- **Phase 4 (Advanced):** Future, as needed

## Success Metrics

**Phase 1:**
- Can model your actual kitchen and print it

**Phase 2:**
- Faster to draw in UI than sketch on paper

**Phase 3:**
- You actually use it for real house projects

## Open Questions

1. Touch/mobile support priority?
2. Should we support 3D view eventually?
3. Integration with other tools (Home Assistant floor plan, etc.)?
4. Collaborative features? (probably no for v1)

## References

- SimpleDraw (simpledraw.app) - inspiration for UI/UX
- JScad2d - proof of JSON→SVG pipeline
- LibreCAD - reference for dimension rendering
- DXF format spec - for future export

---

**Philosophy:** Build the tool you'd actually use. Start simple, stay focused, add features only when you feel the pain of not having them.
