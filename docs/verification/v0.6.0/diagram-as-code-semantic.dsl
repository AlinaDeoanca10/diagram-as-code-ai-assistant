workspace "Diagram-as-Code AI Assistant" "Architecture extracted from static repository evidence." {
    model {
        e_system = softwareSystem "Diagram-as-Code AI Assistant" "The Diagram-as-Code AI Assistant turns architecture descriptions and source evidence into editable C4 diagrams and Structurizr DSL. Observed source languages: Python, JavaScript, TypeScript." {
            e_element_2 = container "diagram-as-code-ai-assistant" "Editor extension. Framework entry point." "VS Code Extension Host" {
                e_element_5 = component "Dependency Graph Analysis" "This component analyzes source or dependency evidence. Source modules include Dependency and Graph responsibilities." "VS Code Extension Host"
            }
            e_element_3 = container "diagram-as-code-frontend" "Frontend application. Framework entry point." "React" {
                e_element_6 = component "View & DSL UI" "This component renders user-facing screens and interaction flows and handles integration requests. Source modules include View and DSL responsibilities." "React"
                e_element_7 = component "User Interface" "This component renders user-facing screens and interaction flows and implements editing and document operations." "React"
                e_element_8 = component "Diagram & C4 UI" "This component renders user-facing screens and interaction flows and projects or renders views. Source modules include Diagram and C4 responsibilities." "React"
                e_element_9 = component "Workspace & DSL Editing" "This component implements editing and document operations. Source modules include Workspace and DSL responsibilities. Source evidence identifies outgoing VS Code webview messages." "React"
                e_element_10 = component "Application Runtime" "Framework entry point." "React"
            }
            e_element_4 = container "backend" "Backend service. FastAPI application declaration." "FastAPI" {
                e_element_11 = component "API" "Responsibility grouped by the source layout." "FastAPI"
                e_element_12 = component "Deberta Evidence Parsing" "This component parses or normalizes input. Source modules include Deberta and Evidence responsibilities." "FastAPI"
                e_element_13 = component "Data Models" "Framework or runtime responsibility declaration." "FastAPI"
                e_element_14 = component "Domain Services" "This component parses or normalizes input." "FastAPI"
            }
        }
        e_element_1 = person "Programmer / Software Developer" "User role in the current product introduction."
        e_element_1 -> e_system "Uses the application"
        e_element_5 -> e_element_9 "Depends on application code" "Source dependency"
        e_element_7 -> e_element_8 "Imports application code" "Source dependency"
        e_element_8 -> e_element_7 "Imports application code" "Source dependency"
        e_element_6 -> e_element_9 "Imports application code" "Source dependency"
        e_element_9 -> e_element_7 "Imports application code" "Source dependency"
        e_element_9 -> e_element_6 "Imports application code" "Source dependency"
        e_element_6 -> e_element_7 "Imports application code" "Source dependency"
        e_element_6 -> e_element_8 "Imports application code" "Source dependency"
        e_element_9 -> e_element_8 "Imports application code" "Source dependency"
        e_element_12 -> e_element_13 "Imports application code" "Source dependency"
        e_element_12 -> e_element_14 "Imports application code" "Source dependency"
        e_element_14 -> e_element_13 "Imports application code" "Source dependency"
        e_element_13 -> e_element_12 "Imports application code" "Source dependency"
        e_element_13 -> e_element_14 "Imports application code" "Source dependency"
        e_element_5 -> e_element_12 "Forwards HTTP requests" "HTTP"
        e_element_6 -> e_element_12 "Calls matching HTTP API" "HTTP"
        e_element_9 -> e_element_5 "Sends webview messages" "VS Code messaging"
    }
    views {
        systemContext e_system "SystemContext" {
            include *
            autolayout lr
        }
        container e_system "Containers" {
            include *
            autolayout lr
        }
        component e_element_2 "Components_element_2" {
            include *
            autolayout lr
        }
        component e_element_3 "Components_element_3" {
            include *
            autolayout lr
        }
        component e_element_4 "Components_element_4" {
            include *
            autolayout lr
        }
    }
}
