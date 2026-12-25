workspace "FitCore" "Architecture extracted from static repository evidence." {
    model {
        e_system = softwareSystem "FitCore" "A full-stack gym management application for members, trainers and administrators. Observed source languages: Java, JavaScript." {
            e_element_4 = container "backend" "Backend service. Service declared by Docker Compose." "Spring Boot" {
                e_element_11 = component "Stripe & Abonament" "This component publishes or handles application events and implements API handling. Source modules include Stripe and Abonament responsibilities. Source evidence identifies server-sent event communication." "Spring MVC"
                e_element_12 = component "API" "This component implements API handling and configures runtime services." "Spring Boot"
                e_element_13 = component "Clasa & Administration API" "This component implements API handling. Source modules include Clasa and Administration responsibilities." "Spring MVC"
                e_element_14 = component "User & Authentication" "This component provides persistence or repository access and handles authentication or access checks. Source modules include User and Authentication responsibilities." "Spring MVC"
                e_element_15 = component "Stripe Offer" "Source modules include Stripe and Offer responsibilities. A confirmed integration connects this component to Stripe." "Spring Boot"
                e_element_16 = component "Plan Antrenament Persistence" "This component provides persistence or repository access. Source modules include Plan and Antrenament responsibilities." "Spring MVC"
                e_element_17 = component "Domain Services" "Responsibility grouped by the source layout." "Spring Boot"
                e_element_18 = component "Stripe Membership" "Source modules include Stripe and Membership responsibilities." "Spring Boot"
                e_element_19 = component "Application Runtime" "Framework entry point." "Spring Boot"
                e_element_20 = component "Authentication" "This component configures runtime services." "Spring Boot"
                e_element_21 = component "Data Access" "Embedded database connection or persistence API." "Spring Boot"
                e_element_22 = component "SQLite (embedded)" "Embedded database connection or persistence API." "SQLite"
            }
            e_element_5 = container "frontend" "Frontend application. Service declared by Docker Compose." "React" {
                e_element_6 = component "Member UI" "This component renders user-facing screens and interaction flows. Source modules include Member responsibilities. A confirmed integration connects this component to Stripe." "React"
                e_element_7 = component "Auth Function" "This component handles authentication or access checks. Source modules include Authentication responsibilities." "React"
                e_element_8 = component "Operations UI" "This component renders user-facing screens and interaction flows. Source modules include Operations responsibilities." "React"
                e_element_9 = component "Authentication" "This component handles authentication or access checks." "React"
                e_element_10 = component "User Interface" "This component renders user-facing screens and interaction flows." "React"
            }
        }
        e_element_1 = person "Member" "User role in the current product introduction."
        e_element_2 = person "Trainer" "User role in the current product introduction."
        e_element_3 = person "Administrator" "User role in the current product introduction."
        e_element_23 = softwareSystem "Stripe" "External destination named by a client or a connection setting." {
            tags "External"
        }
        e_element_1 -> e_system "Uses the application"
        e_element_2 -> e_system "Uses the application"
        e_element_3 -> e_system "Uses the application"
        e_element_21 -> e_element_22 "Persists to embedded database in process" "SQLite"
        e_element_7 -> e_element_8 "Imports application code" "Source dependency"
        e_element_8 -> e_element_9 "Imports application code" "Source dependency"
        e_element_8 -> e_element_10 "Imports application code" "Source dependency"
        e_element_8 -> e_element_6 "Imports application code" "Source dependency"
        e_element_7 -> e_element_6 "Imports application code" "Source dependency"
        e_element_9 -> e_element_6 "Imports application code" "Source dependency"
        e_element_9 -> e_element_7 "Imports application code" "Source dependency"
        e_element_10 -> e_element_6 "Imports application code" "Source dependency"
        e_element_10 -> e_element_9 "Imports application code" "Source dependency"
        e_element_6 -> e_element_9 "Imports application code" "Source dependency"
        e_element_6 -> e_element_8 "Imports application code" "Source dependency"
        e_element_15 -> e_element_17 "Inherits from source types and imports application code" "Source dependency"
        e_element_12 -> e_element_17 "Imports application code" "Source dependency"
        e_element_16 -> e_element_13 "Uses dependency injection and imports application code" "Source dependency"
        e_element_16 -> e_element_17 "Inherits from source types and imports application code" "Source dependency"
        e_element_13 -> e_element_17 "Inherits from source types" "Source dependency"
        e_element_18 -> e_element_15 "Imports application code" "Source dependency"
        e_element_16 -> e_element_14 "Uses dependency injection, inherits from source types and imports application code" "Source dependency"
        e_element_11 -> e_element_15 "Imports application code" "Source dependency"
        e_element_11 -> e_element_18 "Declares constructor dependencies and imports application code" "Source dependency"
        e_element_11 -> e_element_13 "Declares constructor dependencies and imports application code" "Source dependency"
        e_element_13 -> e_element_18 "Uses dependency injection, declares constructor dependencies and imports application code" "Source dependency"
        e_element_13 -> e_element_14 "Uses dependency injection, declares constructor dependencies and imports application code" "Source dependency"
        e_element_13 -> e_element_11 "Uses dependency injection, declares constructor dependencies and imports application code" "Source dependency"
        e_element_16 -> e_element_11 "Uses dependency injection and imports application code" "Source dependency"
        e_element_14 -> e_element_11 "Uses dependency injection and imports application code" "Source dependency"
        e_element_16 -> e_element_18 "Uses dependency injection" "Source dependency"
        e_element_18 -> e_element_11 "Declares constructor dependencies and imports application code" "Source dependency"
        e_element_18 -> e_element_14 "Declares constructor dependencies and imports application code" "Source dependency"
        e_element_6 -> e_element_11 "Calls matching HTTP API" "HTTP"
        e_element_11 -> e_element_8 "Streams server-sent events" "SSE"
        e_element_5 -> e_element_4 "Depends on service (Compose depends_on)" "Startup order"
        e_element_5 -> e_element_4 "Routes requests" "HTTP"
        e_element_6 -> e_element_23 "Redirects browser to hosted checkout" "HTTPS"
        e_element_15 -> e_element_23 "Calls Stripe API" "HTTPS"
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
