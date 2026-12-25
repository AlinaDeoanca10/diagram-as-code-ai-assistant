workspace "react-rust-postgres" "Architecture extracted from static repository evidence." {
    model {
        e_system = softwareSystem "react-rust-postgres" "Repository architecture. Observed source languages: Rust, JavaScript." {
            e_element_1 = container "frontend" "Frontend application. Service declared by Docker Compose." "React" {
                e_element_4 = component "Application Runtime" "Framework entry point." "React"
                e_element_5 = component "Frontend Services" "Responsibility grouped by the source layout." "React"
                e_element_6 = component "Service Clients" "HTTP proxy middleware target declaration." "React"
            }
            e_element_2 = container "backend" "Backend service. Service declared by Docker Compose." "Actix Web" {
                e_element_7 = component "API" "Framework or runtime responsibility declaration." "Actix Web"
            }
            e_element_3 = container "db" "Database. Service declared by Docker Compose." "PostgreSQL"
        }
        e_element_4 -> e_element_5 "Depends on application code" "Source dependency"
        e_element_2 -> e_element_3 "Depends on service (Compose depends_on)" "Startup order"
        e_element_6 -> e_element_2 "Routes requests" "HTTP"
        e_element_2 -> e_element_3 "Connects to database"
        deploymentEnvironment "Unspecified" {
            d_deployment_0 = deploymentNode "Docker Compose" "Compose services declaration." "Docker Compose" {
                d_deployment_1 = deploymentNode "frontend" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_1
                }
                d_deployment_2 = deploymentNode "backend" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_2
                }
                d_deployment_3 = deploymentNode "db" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_3
                }
                d_deployment_4 = deploymentNode "Volume: backend-cache" "Named persistent volume mounted by backend." "Docker persistent volume" {
                }
                d_deployment_5 = deploymentNode "Volume: db-data" "Named persistent volume mounted by db." "Docker persistent volume" {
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
        component e_element_1 "Components_element_1" {
            include *
            autolayout lr
        }
        component e_element_2 "Components_element_2" {
            include *
            autolayout lr
        }
        deployment e_system "Unspecified" "Deployment" {
            include *
            autolayout lr
        }
    }
}
