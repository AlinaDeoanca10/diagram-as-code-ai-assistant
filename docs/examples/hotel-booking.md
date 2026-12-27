# Hotel Booking System DSL walkthrough

We use the hypothetical Hotel Booking System to show how a generated diagram becomes a model you can revise. The example is a walkthrough for generation and manual DSL editing. Its evidence comes from the example description and the supplied DSL.

## Generate from a description

In the standalone app or **From Description** in VS Code, choose **Load Example** or submit this description. Generated names and identifiers may differ from the examples below.

> A hotel booking system allows customers to reserve rooms. The application has a React frontend communicating with a Spring Boot REST API. The backend stores reservations in PostgreSQL and communicates with Stripe to process payments.

Open [the starting workspace](hotel-booking-before.dsl) or [the corrected workspace](hotel-booking-after.dsl) as a DSL file to try the exact examples.

## Edit the Hotel Booking System DSL

The starting workspace models Stripe as an internal container to demonstrate a classification correction. Reuse the identifiers from your own generated DSL when applying the same edits.

### Before editing

Declare people and software systems directly inside `model`, containers inside their owning system, and components inside their owning container. Put relationships directly inside `model`, after both endpoints have been declared. Use an identifier on each side of `->` and give the relationship a description. Put deployment nodes inside a `deploymentEnvironment` and place existing containers with `containerInstance` inside those nodes.

```dsl
workspace "Hotel Booking System" {
    model {
        guest = person "Guest"
        hotel = softwareSystem "Hotel Booking System" {
            website = container "Booking Website"
            api = container "Booking API" {
                reservation = component "Reservation Controller"
                room = component "Room Service"
                payment = component "Payment Client"
            }
            database = container "Hotel Database"
            stripe = container "Stripe" "Payment provider"
        }

        guest -> website "Reserves rooms"
        website -> api "Calls the booking API"
        reservation -> room "Checks room availability"
        room -> database "Stores room data"
        payment -> stripe "Processes payments"

        deploymentEnvironment "Production" {
            deploymentNode "Vercel" {
                containerInstance website
            }
            deploymentNode "AWS EC2" {
                containerInstance api
            }
            deploymentNode "Amazon RDS" {
                containerInstance database
            }
        }
    }
    views {
        systemContext hotel "SystemContext" {
            include *
        }
        container hotel "Containers" {
            include *
        }
        component api "BookingAPIComponents" {
            include *
        }
        deployment hotel "Production" "Deployment" {
            include *
        }
    }
}
```

### After editing

- **Correction to the original architecture.** Move `stripe` out of the Hotel Booking System and redeclare it directly in `model` as a `softwareSystem` with `tags "External"`. Keep its identifier so the Payment Client relationship still resolves. Remove any `containerInstance stripe` line if the draft contains one. Deployment instances reference containers.
- **Hypothetical additions.** Add a Reservation Controller → Payment Client relationship. Add Notification Service inside Booking API, then declare SendGrid as an external system and connect Notification Service to it.

For the sample workspace, replace the `model` block with the version below and keep the `views` block. In generated DSL, make the equivalent edits in place.

```dsl
model {
    guest = person "Guest"
    hotel = softwareSystem "Hotel Booking System" {
        website = container "Booking Website"
        api = container "Booking API" {
            reservation = component "Reservation Controller"
            room = component "Room Service"
            payment = component "Payment Client"
            notification = component "Notification Service"
        }
        database = container "Hotel Database"
    }
    stripe = softwareSystem "Stripe" "Payment provider" {
        tags "External"
    }
    sendgrid = softwareSystem "SendGrid" "Email delivery provider" {
        tags "External"
    }

    guest -> website "Reserves rooms"
    website -> api "Calls the booking API"
    reservation -> room "Checks room availability"
    reservation -> payment "Requests payment"
    room -> database "Stores room data"
    payment -> stripe "Processes payments"
    notification -> sendgrid "Sends booking confirmation emails" "HTTPS"

    deploymentEnvironment "Production" {
        deploymentNode "Vercel" {
            containerInstance website
        }
        deploymentNode "AWS EC2" {
            containerInstance api
        }
        deploymentNode "Amazon RDS" {
            containerInstance database
        }
    }
}
```

### Apply, preview, and recover

1. Select **Apply DSL** to check syntax and model structure. A successful apply refreshes the diagrams from the edited workspace.
2. Open **Component: Booking API** to inspect both new relationships. Check **System Context** and **Container** for Stripe and SendGrid as external dependencies, then check **Deployment** for the three container placements.
3. If validation fails, read the diagnostic and its line number when shown. The draft stays editable and the diagrams keep showing the last valid architecture. Fix the draft and apply again, or select **Revert draft** to restore the last valid DSL.
4. Use **Download .dsl** to keep a copy. Copy and download both use the current editor text, so apply first if you want a validated copy. **Generate Diagrams** and **Clear** ask before replacing or discarding manual edits.
