workspace "Diagram-as-Code AI Assistant" "Architecture extracted from static repository evidence." {
    model {
        e_system = softwareSystem "Diagram-as-Code AI Assistant" "The Diagram-as-Code AI Assistant turns architecture descriptions and source evidence into editable C4 diagrams and Structurizr DSL. Observed source languages: Python, JavaScript, TypeScript." {
            e_element_2 = container "diagram-as-code-ai-assistant" "Editor extension. Framework entry point." "VS Code Extension Host" {
                e_element_5 = component "Workspace State" "Framework or runtime responsibility declaration." "VS Code Extension Host"
                e_element_6 = component "Source Scanning" "Framework or runtime responsibility declaration." "VS Code Extension Host"
                e_element_15 = component "HTTP Forwarding" "HTTP forwarding of a validated route prefix. HTTP Forwarding forwards HTTP requests to API." "HTTP"
                e_element_17 = component "Webview Request Handler" "VS Code webview message discriminator." "VS Code messaging"
            }
            e_element_3 = container "diagram-as-code-frontend" "Frontend application. Framework entry point." "React" {
                e_element_7 = component "User Interface" "Responsibility grouped by the source layout." "React"
                e_element_8 = component "Workspace State" "Framework or runtime responsibility declaration." "React"
                e_element_9 = component "Application Runtime" "Framework entry point." "React"
                e_element_10 = component "Backend API Client" "HTTP request path uses a declared local default origin. Backend API Client calls API." "React"
                e_element_11 = component "Frontend Services" "Responsibility grouped by the source layout." "React"
                e_element_16 = component "Webview Bridge" "VS Code webview message declaration. Webview Bridge sends editor messages to Webview Request Handler." "VS Code messaging"
            }
            e_element_4 = container "backend" "Backend service. FastAPI application declaration." "FastAPI" {
                e_element_12 = component "API" "FastAPI application or router declaration." "FastAPI"
                e_element_13 = component "Data Models" "Framework or runtime responsibility declaration." "FastAPI"
                e_element_14 = component "Domain Services" "Responsibility grouped by the source layout." "FastAPI"
            }
        }
        e_element_1 = person "Programmer / Software Developer" "User role in the current product introduction."
        e_element_1 -> e_system "Uses the application"
        e_element_5 -> e_element_11 "Imports application code" "Source import"
        e_element_5 -> e_element_6 "Imports application code" "Source import"
        e_element_7 -> e_element_11 "Imports application code" "Source import"
        e_element_8 -> e_element_10 "Imports application code" "Source import"
        e_element_8 -> e_element_11 "Imports application code" "Source import"
        e_element_7 -> e_element_8 "Imports application code" "Source import"
        e_element_7 -> e_element_10 "Imports application code" "Source import"
        e_element_10 -> e_element_11 "Imports application code" "Source import"
        e_element_11 -> e_element_10 "Imports application code" "Source import"
        e_element_12 -> e_element_13 "Imports application code" "Source import"
        e_element_12 -> e_element_14 "Imports application code" "Source import"
        e_element_14 -> e_element_13 "Imports application code" "Source import"
        e_element_13 -> e_element_14 "Imports application code" "Source import"
        e_element_15 -> e_element_12 "Forwards HTTP requests" "HTTP"
        e_element_10 -> e_element_12 "Calls matching HTTP API" "HTTP"
        e_element_16 -> e_element_17 "Sends webview messages" "VS Code messaging"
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
