workspace "react-java-mysql" "Architecture extracted from static repository evidence." {
    model {
        e_system = softwareSystem "react-java-mysql" "Repository architecture. Observed source languages: Java, TypeScript, JavaScript." {
            e_element_1 = container "backend" "Backend service. Service declared by Docker Compose." "Spring Boot" {
                e_element_7 = component "Application Runtime" "Framework entry point." "Spring Boot"
                e_element_8 = component "API" "Framework or runtime responsibility declaration." "Spring MVC"
                e_element_9 = component "Data Models" "Framework or runtime responsibility declaration." "Spring Boot"
                e_element_10 = component "Data Access" "Framework or runtime responsibility declaration." "Spring Boot"
            }
            e_element_2 = container "db" "Database. Service declared by Docker Compose." "MariaDB"
            e_element_3 = container "frontend" "Frontend application. Service declared by Docker Compose." "React" {
                e_element_4 = component "Application Runtime" "Framework entry point." "React"
                e_element_5 = component "Frontend Services" "Responsibility grouped by the source layout." "React"
                e_element_6 = component "Service Clients" "HTTP proxy middleware target declaration." "React"
            }
        }
        e_element_4 -> e_element_5 "Imports application code" "Source import"
        e_element_8 -> e_element_9 "Imports application code" "Source import"
        e_element_8 -> e_element_10 "Imports application code" "Source import"
        e_element_8 -> e_element_10 "Declares an injected dependency" "Source type"
        e_element_10 -> e_element_9 "Imports application code" "Source import"
        e_element_1 -> e_element_2 "Depends on service (Compose depends_on)" "Startup order"
        e_element_3 -> e_element_1 "Depends on service (Compose depends_on)" "Startup order"
        e_element_6 -> e_element_1 "Routes requests" "HTTP"
        e_element_1 -> e_element_2 "Connects to database"
        deploymentEnvironment "Unspecified" {
            d_deployment_0 = deploymentNode "Docker Compose" "Compose services declaration." "Docker Compose" {
                d_deployment_1 = deploymentNode "backend" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_1
                }
                d_deployment_2 = deploymentNode "db" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_2
                }
                d_deployment_3 = deploymentNode "frontend" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_3
                }
                d_deployment_4 = deploymentNode "Volume: db-data" "Named persistent volume mounted by db." "Docker persistent volume" {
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
        component e_element_3 "Components_element_3" {
            include *
            autolayout lr
        }
        deployment e_system "Unspecified" "Deployment" {
            include *
            autolayout lr
        }
    }
}
