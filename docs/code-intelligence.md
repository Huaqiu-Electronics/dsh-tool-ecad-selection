# Code intelligence workflow

Use available graph tools first to locate code and narrow the affected scope, then verify the implementation and relevant tests before editing. Current source and enforced configuration take precedence when a graph disagrees with the filesystem. An empty result may mean the graph is incomplete or a relationship is dynamic.

For indexed repositories with `.codegraph/`, use `codegraph_explore` or `codegraph explore "<symbols or question>"`. Query named files or symbols for line-numbered source and their call paths. Do not initialize an absent index without a request. After large path moves, run `codegraph sync` before relying on the graph.

When the code-review-graph MCP tools are available:

| Task                              | Tools                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------- |
| Locate implementation             | `semantic_search_nodes_tool`, `query_graph_tool`                              |
| Assess impact                     | `get_impact_radius_tool`, `get_affected_flows_tool`                           |
| Review changes                    | `detect_changes_tool`, `get_review_context_tool`                              |
| Trace callers, imports or tests   | `query_graph_tool` with `callers_of`, `callees_of`, `imports_of`, `tests_for` |
| Understand architecture           | `get_architecture_overview_tool`, `list_communities_tool`                     |
| Plan a rename or dead-code change | `refactor_tool`                                                               |

Graph hooks may update automatically; confirm freshness after edits. For behavior, retries, fallbacks, recovery and compatibility, verify exact source and tests before concluding. Use ast-grep for structural queries, refactoring, custom lint, security scanning and API migrations. Use `rg` for text and `fd` for file matching. Keep potentially large command output byte-capped.
