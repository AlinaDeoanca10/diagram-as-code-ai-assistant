workspace "Hotel Booking System" "A hotel booking system allows customers to reserve rooms. It has a React frontend communicating with a Spring Boot REST API. The backend stores reservations in PostgreSQL and uses Stripe for processing payments." {
    model {
        e_system = softwareSystem "Hotel Booking System" "Software system explicitly named in the description" {
            e_frontend = container "React Frontend" "Web frontend" "React"
            e_backend = container "Spring Boot Backend" "Backend application" "Spring Boot"
            e_database = container "PostgreSQL Database" "Persistent data storage" "PostgreSQL"
        }
        e_customer = person "Customer" "Person mentioned in the architecture description"
        e_stripe = softwareSystem "Stripe" "External payments provider" {
            tags "External"
        }
        e_customer -> e_frontend "Uses"
        e_frontend -> e_backend "Calls API" "HTTP/REST"
        e_backend -> e_database "Stores or retrieves data"
        e_backend -> e_stripe "Processes payments"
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
    }
}
