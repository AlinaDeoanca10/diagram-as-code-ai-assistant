workspace "FitCore" "Architecture extracted from static repository evidence." {
    model {
        e_system = softwareSystem "FitCore" "A full-stack gym management application for members, trainers and administrators. Observed source languages: Java, JavaScript." {
            e_element_4 = container "backend" "Backend service. Service declared by Docker Compose." "Spring Boot" {
                e_element_13 = component "Messaging" "Framework or runtime responsibility declaration." "Spring MVC"
                e_element_14 = component "API" "Framework or runtime responsibility declaration." "Spring Boot"
                e_element_15 = component "Authentication" "Responsibility grouped by the source layout." "Spring MVC"
                e_element_16 = component "Domain Services" "Framework or runtime responsibility declaration." "Spring Boot"
                e_element_17 = component "Application Runtime" "Framework entry point." "Spring Boot"
                e_element_18 = component "Data Models" "Framework or runtime responsibility declaration." "Spring Boot"
                e_element_19 = component "Data Access" "Embedded database connection or persistence API." "Spring Boot"
                e_element_20 = component "Integrations" "Stripe SDK operation through a typed client; default provider endpoint." "Spring Boot"
                e_element_21 = component "SQLite (embedded)" "Embedded database connection or persistence API." "SQLite"
                e_element_23 = component "Event Streams" "Spring HTTP route declaration." "SSE"
            }
            e_element_5 = container "frontend" "Frontend application. Service declared by Docker Compose." "React" {
                e_element_6 = component "Backend API Client" "HTTP client declares a relative API base." "React"
                e_element_7 = component "Authentication" "Responsibility grouped by the source layout." "React"
                e_element_8 = component "User Interface" "Responsibility grouped by the source layout." "React"
                e_element_9 = component "Workspace State" "Responsibility grouped by the source layout." "React"
                e_element_10 = component "Messaging" "Framework or runtime responsibility declaration." "React"
                e_element_11 = component "Application Runtime" "Framework entry point." "React"
                e_element_12 = component "Service Clients" "Browser navigation restricted to the Stripe Checkout host." "React"
                e_element_22 = component "Live Updates" "EventSource subscription path." "SSE"
            }
        }
        e_element_1 = person "Member" "User role in the current product introduction."
        e_element_2 = person "Trainer" "User role in the current product introduction."
        e_element_3 = person "Administrator" "User role in the current product introduction."
        e_element_24 = softwareSystem "Stripe" "External destination named by a client or a connection setting." {
            tags "External"
        }
        e_element_1 -> e_system "Uses the application"
        e_element_2 -> e_system "Uses the application"
        e_element_3 -> e_system "Uses the application"
        e_element_19 -> e_element_21 "Persists to embedded database in process" "SQLite"
        e_element_7 -> e_element_6 "Imports application code" "Source import"
        e_element_7 -> e_element_8 "Imports application code" "Source import"
        e_element_8 -> e_element_6 "Imports application code" "Source import"
        e_element_8 -> e_element_7 "Imports application code" "Source import"
        e_element_9 -> e_element_10 "Imports application code" "Source import"
        e_element_9 -> e_element_6 "Imports application code" "Source import"
        e_element_10 -> e_element_7 "Imports application code" "Source import"
        e_element_8 -> e_element_9 "Imports application code" "Source import"
        e_element_8 -> e_element_10 "Imports application code" "Source import"
        e_element_8 -> e_element_12 "Imports application code" "Source import"
        e_element_13 -> e_element_16 "Imports application code" "Source import"
        e_element_13 -> e_element_15 "Imports application code" "Source import"
        e_element_13 -> e_element_16 "Declares a constructor dependency" "Source type"
        e_element_13 -> e_element_15 "Declares a constructor dependency" "Source type"
        e_element_14 -> e_element_16 "Imports application code" "Source import"
        e_element_14 -> e_element_16 "Declares a constructor dependency" "Source type"
        e_element_14 -> e_element_18 "Imports application code" "Source import"
        e_element_14 -> e_element_16 "Declares an injected dependency" "Source type"
        e_element_16 -> e_element_18 "Imports application code" "Source import"
        e_element_16 -> e_element_19 "Imports application code" "Source import"
        e_element_16 -> e_element_19 "Declares a constructor dependency" "Source type"
        e_element_19 -> e_element_18 "Imports application code" "Source import"
        e_element_15 -> e_element_19 "Imports application code" "Source import"
        e_element_15 -> e_element_19 "Declares a constructor dependency" "Source type"
        e_element_15 -> e_element_18 "Imports application code" "Source import"
        e_element_15 -> e_element_18 "Declares a constructor dependency" "Source type"
        e_element_16 -> e_element_15 "Imports application code" "Source import"
        e_element_16 -> e_element_15 "Declares a constructor dependency" "Source type"
        e_element_16 -> e_element_15 "Declares an injected dependency" "Source type"
        e_element_16 -> e_element_19 "Declares an injected dependency" "Source type"
        e_element_16 -> e_element_13 "Imports application code" "Source import"
        e_element_20 -> e_element_18 "Imports application code" "Source import"
        e_element_20 -> e_element_16 "Imports application code" "Source import"
        e_element_6 -> e_element_14 "Calls matching HTTP API" "HTTP"
        e_element_23 -> e_element_22 "Streams server-sent events" "SSE"
        e_element_5 -> e_element_4 "Depends on service (Compose depends_on)" "Startup order"
        e_element_5 -> e_element_4 "Routes requests" "HTTP"
        e_element_12 -> e_element_24 "Redirects browser to hosted checkout" "HTTPS"
        e_element_20 -> e_element_24 "Calls Stripe API" "HTTPS"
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
