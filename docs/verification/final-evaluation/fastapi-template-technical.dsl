workspace "Full Stack FastAPI Template" "Architecture extracted from static repository evidence." {
    model {
        e_system = softwareSystem "Full Stack FastAPI Template" "Repository architecture. Observed source languages: Python, TypeScript." {
            e_element_1 = container "proxy" "Gateway. Service declared by Docker Compose." "Traefik"
            e_element_2 = container "db" "Database. Service declared by Docker Compose." "PostgreSQL"
            e_element_3 = container "adminer" "Runtime service. Service declared by Docker Compose."
            e_element_4 = container "backend" "Backend service. Service declared by Docker Compose." "FastAPI" {
                e_element_11 = component "API" "This component implements API handling." "FastAPI"
                e_element_12 = component "Data Access" "Framework or runtime responsibility declaration." "FastAPI"
                e_element_13 = component "Authentication" "This component handles authentication or access checks." "FastAPI"
                e_element_14 = component "Application Runtime" "Python executable entry point." "FastAPI"
                e_element_15 = component "Data Models" "Responsibility grouped by the source layout." "FastAPI"
            }
            e_element_5 = container "frontend" "Frontend application. Dockerfile image recipe; runtime placement is unspecified." "React" {
                e_element_6 = component "Integrations" "Responsibility grouped by the source layout." "React"
                e_element_7 = component "User Interface" "This component renders user-facing screens and interaction flows." "React"
                e_element_8 = component "Workspace State" "This component handles authentication or access checks." "React"
                e_element_9 = component "Application Runtime" "Framework entry point." "React"
                e_element_10 = component "API" "Responsibility grouped by the source layout." "React"
            }
        }
        e_element_9 -> e_element_6 "Imports application code" "Source dependency"
        e_element_9 -> e_element_7 "Imports application code" "Source dependency"
        e_element_11 -> e_element_13 "Imports application code" "Source dependency"
        e_element_11 -> e_element_12 "Imports application code" "Source dependency"
        e_element_11 -> e_element_15 "Imports application code" "Source dependency"
        e_element_12 -> e_element_15 "Imports application code" "Source dependency"
        e_element_14 -> e_element_12 "Imports application code" "Source dependency"
        e_element_3 -> e_element_2 "Depends on service (Compose depends_on)" "Startup order"
        e_element_4 -> e_element_2 "Depends on service (Compose depends_on)" "Startup order"
        deploymentEnvironment "Unspecified" {
            d_deployment_0 = deploymentNode "Docker Compose" "Compose services declaration." "Docker Compose" {
                d_deployment_1 = deploymentNode "proxy" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_1
                }
                d_deployment_2 = deploymentNode "db" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_2
                }
                d_deployment_3 = deploymentNode "adminer" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_3
                }
                d_deployment_4 = deploymentNode "backend" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_4
                }
                d_deployment_5 = deploymentNode "Volume: app-db-data" "Named persistent volume mounted by db." "Docker persistent volume" {
                }
            }
        }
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
        component e_element_4 "Components_element_4" {
            include *
            autolayout lr
        }
        component e_element_5 "Components_element_5" {
            include *
            autolayout lr
        }
        deployment e_system "Unspecified" "Deployment" {
            include *
            autolayout lr
        }
    }
}
