# PCB board-outline glossary

This glossary defines the terms used by the DSH board-outline workflow. It describes user-facing domain concepts and keeps them distinct from implementation names.

## Board geometry

**Board outline**:
The closed `Edge.Cuts` boundary that defines the material region of a PCB.
_Avoid_: board frame when referring to the KiCad geometry itself.

**Irregular board outline**:
A board outline made from a non-rectangular arrangement of edges, such as a concave, asymmetric, X-shaped, or H-shaped outline.
_Avoid_: special board shape.

**Interior cutout**:
A closed region inside the board outline where PCB material is removed.
_Avoid_: hole when referring to a slot or larger removed region.

**Mounting hole**:
A mechanical hole used to attach the PCB to an enclosure, frame, or other assembly.
_Avoid_: cutout when referring to a fastener hole.

**Valid board outline**:
A board outline whose closed regions have coincident endpoints, do not self-intersect, and define legal interior cutouts.
_Avoid_: usable board outline when the geometry has not passed validation.

## DSH workflow

**Board-outline candidate**:
A proposed board outline with its dimensions, holes, constraints, and supporting evidence before DSH writes it to the PCB.
_Avoid_: proposal in user-facing text.

**Automatic creation**:
The workflow that creates a board outline without an extra confirmation when the user has not requested a preview and one candidate satisfies the known constraints.
_Avoid_: automatic approval.

**Preview**:
A board-outline candidate shown to the user without writing it to the current PCB.
_Avoid_: applied outline.

**Board-outline replacement**:
An operation that replaces an existing valid board outline with a user-selected candidate as one reversible PCB edit.
_Avoid_: board reset.

**Mechanical constraint**:
A required physical condition that affects the board outline, such as an installation hole position, enclosure boundary, connector clearance, or mandated board size.
_Avoid_: preference when violating it makes the board unusable.
