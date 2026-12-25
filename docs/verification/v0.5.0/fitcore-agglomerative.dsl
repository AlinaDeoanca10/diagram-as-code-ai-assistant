workspace "FitCore" "Architecture extracted from static repository evidence." {
    model {
        e_system = softwareSystem "FitCore" "A full-stack gym management application for members, trainers and administrators. Observed source languages: Java, JavaScript." {
            e_element_4 = container "backend" "Backend service. Service declared by Docker Compose." "Spring Boot" {
                e_element_13 = component "Abonament Function" "Framework or runtime responsibility declaration." "Spring MVC"
                e_element_14 = component "API" "Framework or runtime responsibility declaration." "Spring Boot"
                e_element_15 = component "Admin Function" "Framework or runtime responsibility declaration." "Spring MVC"
                e_element_16 = component "Auth Function" "Responsibility grouped by the source layout." "Spring MVC"
                e_element_17 = component "Clasa Function" "Framework or runtime responsibility declaration." "Spring MVC"
                e_element_18 = component "Antrenor Function" "Framework or runtime responsibility declaration." "Spring MVC"
                e_element_19 = component "Antrenament Function" "Framework or runtime responsibility declaration." "Spring MVC"
                e_element_20 = component "Rezervare Function" "Framework or runtime responsibility declaration." "Spring MVC"
                e_element_21 = component "Domain Services" "Framework or runtime responsibility declaration." "Spring Boot"
                e_element_22 = component "Application Runtime" "Framework entry point." "Spring Boot"
                e_element_23 = component "Membership Function" "Framework or runtime responsibility declaration." "Spring Boot"
                e_element_24 = component "Data Models" "Framework or runtime responsibility declaration." "Spring Boot"
                e_element_25 = component "Colaborare Function" "Framework or runtime responsibility declaration." "Spring Boot"
                e_element_26 = component "Data Access" "Embedded database connection or persistence API." "Spring Boot"
                e_element_27 = component "User Function" "Responsibility grouped by the source layout." "Spring Boot"
                e_element_28 = component "Authentication" "Responsibility grouped by the source layout." "Spring Boot"
                e_element_29 = component "Integrations" "Stripe SDK operation through a typed client; default provider endpoint." "Spring Boot"
                e_element_30 = component "SQLite (embedded)" "Embedded database connection or persistence API." "SQLite"
            }
            e_element_5 = container "frontend" "Frontend application. Service declared by Docker Compose." "React" {
                e_element_6 = component "Backend API Client" "HTTP client declares a relative API base." "React"
                e_element_7 = component "Authentication" "Responsibility grouped by the source layout." "React"
                e_element_8 = component "User Interface" "Responsibility grouped by the source layout." "React"
                e_element_9 = component "Workspace State" "Responsibility grouped by the source layout." "React"
                e_element_10 = component "Messaging" "Framework or runtime responsibility declaration." "React"
                e_element_11 = component "Application Runtime" "Framework entry point." "React"
                e_element_12 = component "Service Clients" "Browser navigation restricted to the Stripe Checkout host." "React"
                e_element_31 = component "Live Updates" "EventSource subscription path." "SSE"
            }
        }
        e_element_1 = person "Member" "User role in the current product introduction."
        e_element_2 = person "Trainer" "User role in the current product introduction."
        e_element_3 = person "Administrator" "User role in the current product introduction."
        e_element_32 = softwareSystem "Stripe" "External destination named by a client or a connection setting." {
            tags "External"
        }
        e_element_1 -> e_system "Uses the application"
        e_element_2 -> e_system "Uses the application"
        e_element_3 -> e_system "Uses the application"
        e_element_26 -> e_element_30 "Persists to embedded database in process" "SQLite"
        e_element_7 -> e_element_6 "Depends on application code" "Source dependency"
        e_element_7 -> e_element_8 "Depends on application code" "Source dependency"
        e_element_8 -> e_element_6 "Depends on application code" "Source dependency"
        e_element_8 -> e_element_7 "Depends on application code" "Source dependency"
        e_element_9 -> e_element_10 "Depends on application code" "Source dependency"
        e_element_9 -> e_element_6 "Depends on application code" "Source dependency"
        e_element_10 -> e_element_7 "Depends on application code" "Source dependency"
        e_element_8 -> e_element_9 "Depends on application code" "Source dependency"
        e_element_8 -> e_element_10 "Depends on application code" "Source dependency"
        e_element_8 -> e_element_12 "Depends on application code" "Source dependency"
        e_element_15 -> e_element_21 "Depends on application code" "Source dependency"
        e_element_16 -> e_element_28 "Depends on application code" "Source dependency"
        e_element_14 -> e_element_21 "Depends on application code" "Source dependency"
        e_element_18 -> e_element_17 "Depends on application code" "Source dependency"
        e_element_18 -> e_element_24 "Depends on application code" "Source dependency"
        e_element_18 -> e_element_25 "Depends on application code" "Source dependency"
        e_element_18 -> e_element_21 "Depends on application code" "Source dependency"
        e_element_19 -> e_element_24 "Depends on application code" "Source dependency"
        e_element_21 -> e_element_24 "Depends on application code" "Source dependency"
        e_element_21 -> e_element_23 "Depends on application code" "Source dependency"
        e_element_23 -> e_element_24 "Depends on application code" "Source dependency"
        e_element_15 -> e_element_24 "Depends on application code" "Source dependency"
        e_element_16 -> e_element_24 "Depends on application code" "Source dependency"
        e_element_25 -> e_element_24 "Depends on application code" "Source dependency"
        e_element_26 -> e_element_24 "Depends on application code" "Source dependency"
        e_element_17 -> e_element_24 "Depends on application code" "Source dependency"
        e_element_27 -> e_element_24 "Depends on application code" "Source dependency"
        e_element_28 -> e_element_24 "Depends on application code" "Source dependency"
        e_element_13 -> e_element_24 "Depends on application code" "Source dependency"
        e_element_13 -> e_element_25 "Depends on application code" "Source dependency"
        e_element_13 -> e_element_21 "Depends on application code" "Source dependency"
        e_element_15 -> e_element_23 "Depends on application code" "Source dependency"
        e_element_15 -> e_element_27 "Depends on application code" "Source dependency"
        e_element_15 -> e_element_13 "Depends on application code" "Source dependency"
        e_element_18 -> e_element_13 "Depends on application code" "Source dependency"
        e_element_18 -> e_element_27 "Depends on application code" "Source dependency"
        e_element_16 -> e_element_13 "Depends on application code" "Source dependency"
        e_element_16 -> e_element_27 "Depends on application code" "Source dependency"
        e_element_17 -> e_element_21 "Depends on application code" "Source dependency"
        e_element_17 -> e_element_15 "Depends on application code" "Source dependency"
        e_element_17 -> e_element_25 "Depends on application code" "Source dependency"
        e_element_17 -> e_element_13 "Depends on application code" "Source dependency"
        e_element_25 -> e_element_21 "Depends on application code" "Source dependency"
        e_element_25 -> e_element_13 "Depends on application code" "Source dependency"
        e_element_25 -> e_element_16 "Depends on application code" "Source dependency"
        e_element_25 -> e_element_23 "Depends on application code" "Source dependency"
        e_element_25 -> e_element_18 "Depends on application code" "Source dependency"
        e_element_19 -> e_element_25 "Depends on application code" "Source dependency"
        e_element_19 -> e_element_13 "Depends on application code" "Source dependency"
        e_element_19 -> e_element_16 "Depends on application code" "Source dependency"
        e_element_19 -> e_element_23 "Depends on application code" "Source dependency"
        e_element_19 -> e_element_18 "Depends on application code" "Source dependency"
        e_element_20 -> e_element_24 "Depends on application code" "Source dependency"
        e_element_20 -> e_element_21 "Depends on application code" "Source dependency"
        e_element_20 -> e_element_25 "Depends on application code" "Source dependency"
        e_element_20 -> e_element_13 "Depends on application code" "Source dependency"
        e_element_20 -> e_element_16 "Depends on application code" "Source dependency"
        e_element_20 -> e_element_15 "Depends on application code" "Source dependency"
        e_element_20 -> e_element_17 "Depends on application code" "Source dependency"
        e_element_20 -> e_element_23 "Depends on application code" "Source dependency"
        e_element_21 -> e_element_26 "Depends on application code" "Source dependency"
        e_element_21 -> e_element_13 "Depends on application code" "Source dependency"
        e_element_23 -> e_element_21 "Depends on application code" "Source dependency"
        e_element_23 -> e_element_13 "Depends on application code" "Source dependency"
        e_element_23 -> e_element_16 "Depends on application code" "Source dependency"
        e_element_23 -> e_element_26 "Depends on application code" "Source dependency"
        e_element_29 -> e_element_24 "Depends on application code" "Source dependency"
        e_element_29 -> e_element_21 "Depends on application code" "Source dependency"
        e_element_14 -> e_element_23 "Depends on application code" "Source dependency"
        e_element_6 -> e_element_13 "Calls matching HTTP API" "HTTP"
        e_element_13 -> e_element_31 "Streams server-sent events" "SSE"
        e_element_5 -> e_element_4 "Depends on service (Compose depends_on)" "Startup order"
        e_element_5 -> e_element_4 "Routes requests" "HTTP"
        e_element_12 -> e_element_32 "Redirects browser to hosted checkout" "HTTPS"
        e_element_29 -> e_element_32 "Calls Stripe API" "HTTPS"
        deploymentEnvironment "Development" {
            d_deployment_0 = deploymentNode "Docker Compose (Development)" "Compose services declaration." "Docker Compose" {
                d_deployment_1 = deploymentNode "backend" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_4
                }
                d_deployment_2 = deploymentNode "frontend" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_5
                }
                d_deployment_3 = deploymentNode "stripe-cli" "Optional tooling or service. Compose profiles: stripe-webhooks." "Docker service (optional profile)" {
                }
                d_deployment_4 = deploymentNode "Volume: sqlite-v2" "Named persistent volume mounted by backend." "Docker persistent volume" {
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
        deployment e_system "Development" "Deployment" {
            include *
            autolayout lr
        }
    }
}
